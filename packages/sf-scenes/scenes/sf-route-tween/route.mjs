import { extent } from '../../src/geometry.mjs';
import map from './map.json' with { type: 'json' };
import { project } from './map-config.mjs';

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const mix = (a, b, u) => a.map((value, axis) => value + (b[axis] - value) * u);
const distance = (a, b) => Math.hypot(...a.map((value, axis) => value - b[axis]));
const smoothstep = u => u * u * (3 - 2 * u);

export function terrainHeight(x, z) {
  const { origin: [left, top], spacing: [dx, dz], columns, rows, heights } = map.terrain;
  const u = clamp((x - left) / dx, 0, columns - 1), v = clamp((z - top) / dz, 0, rows - 1);
  const col = Math.min(Math.floor(u), columns - 2), row = Math.min(Math.floor(v), rows - 2);
  const a = u - col, b = v - row, i = row * columns + col;
  const upper = heights[i] * (1 - a) + heights[i + 1] * a;
  const lower = heights[i + columns] * (1 - a) + heights[i + columns + 1] * a;
  return upper * (1 - b) + lower * b;
}

function metrics(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths.at(-1) + distance(points[i - 1], points[i]));
  return { lengths, length: lengths.at(-1) };
}

const vertices = new Map();
function vertex(id, point) {
  if (!vertices.has(id)) vertices.set(id, { point, outgoing: [], incoming: 0 });
  return vertices.get(id);
}
for (const [name, from, to, direction, , points] of map.streets) {
  if (!['B', 'F', 'T'].includes(direction) || points.length < 2) continue;
  const a = vertex(from, points[0]), b = vertex(to, points.at(-1));
  const { length } = metrics(points);
  if (direction !== 'T') {
    a.outgoing.push({ to, name, points, length });
    b.incoming++;
  }
  if (direction !== 'F') {
    b.outgoing.push({ to: from, name, points: points.toReversed(), length });
    a.incoming++;
  }
}

function nearestJunction(coordinate, eligible) {
  const point = project(coordinate);
  let best;
  let closest = Infinity;
  for (const [id, candidate] of vertices) {
    if (!eligible(candidate)) continue;
    const d = distance(point, candidate.point);
    if (d < closest) [best, closest] = [id, d];
  }
  return best;
}

export function streetRoute(from, to) {
  const start = nearestJunction(from, node => node.outgoing.length);
  const end = nearestJunction(to, node => node.incoming);
  if (start === end) return { source: 'offline', points: [vertices.get(start).point], streets: [] };
  const queue = new Set([start]);
  const costs = new Map([[start, 0]]);
  const previous = new Map();
  while (queue.size) {
    let next;
    for (const id of queue) if (next === undefined || costs.get(id) < costs.get(next)) next = id;
    if (next === end) {
      const edges = [];
      for (let at = end; at !== start;) {
        const { from: prior, edge } = previous.get(at);
        edges.push(edge);
        at = prior;
      }
      edges.reverse();
      return { source: 'offline', points: edges.flatMap(({ points }, i) => i ? points.slice(1) : points),
        streets: edges.map(({ name }) => name).filter((name, i, names) => i === 0 || name !== names[i - 1]) };
    }
    queue.delete(next);
    for (const edge of vertices.get(next).outgoing) {
      const cost = costs.get(next) + edge.length;
      if (cost >= (costs.get(edge.to) ?? Infinity)) continue;
      costs.set(edge.to, cost);
      previous.set(edge.to, { from: next, edge });
      queue.add(edge.to);
    }
  }
  throw new Error('No connected route in the local street graph.');
}

export async function findRoute(from, to, { offline = false, fetchRoute = globalThis.fetch, signal } = {}) {
  if (!offline) {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.join(',')};${to.join(',')}?overview=full&geometries=geojson&steps=true`;
    try {
      const timeout = AbortSignal.timeout(3_500);
      const response = await fetchRoute(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
      const { code, routes } = await response.json();
      const route = routes?.[0];
      const coordinates = route?.geometry?.coordinates;
      if (code === 'Ok' && coordinates?.length >= 2 && coordinates.every(point =>
        Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
        const streets = (route.legs ?? []).flatMap(leg => (leg.steps ?? []).map(step => step.name).filter(Boolean));
        return { source: 'live', points: coordinates.map(project), streets: [...new Set(streets)] };
      }
    } catch {
      signal?.throwIfAborted();
    }
  }
  return streetRoute(from, to);
}

function atDistance(points, lengths, metres) {
  if (metres <= 0) return points[0];
  if (metres >= lengths.at(-1)) return points.at(-1);
  let lo = 0, hi = lengths.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lengths[mid] <= metres) lo = mid;
    else hi = mid;
  }
  return mix(points[lo], points[hi], (metres - lengths[lo]) / (lengths[hi] - lengths[lo]));
}

export function makeRail(points, height = terrainHeight) {
  const clean = points.reduce((path, point) => {
    if (!path.length || distance(path.at(-1), point) > 0.05) path.push(point);
    return path;
  }, []);
  const onGround = ([x, z]) => [x, Math.max(0.25, height(x, z)), z];
  const rail = [onGround(clean[0])];
  const turns = [];
  let along = 0;
  for (let i = 1; i < clean.length; i++) {
    const a = clean[i - 1], b = clean[i];
    const steps = Math.ceil(distance(a, b) / 8);
    for (let j = 1; j <= steps; j++) {
      const next = onGround(mix(a, b, j / steps));
      along += distance(rail.at(-1), next);
      rail.push(next);
    }
    if (i + 1 < clean.length) {
      const c = clean[i + 1];
      const cosine = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (distance(a, b) * distance(b, c));
      turns.push({ metres: along, angle: Math.acos(clamp(cosine, -1, 1)) });
    }
  }
  return { rail, turns, ...metrics(rail) };
}

export function sampleRail({ rail, lengths, length }, u) {
  return atDistance(rail, lengths, u * length);
}

export function speedAt(metres, length, turns, landmarkDistances = []) {
  const pins = [0, ...landmarkDistances, length];
  const envelope = (center, width) => Math.exp(-(((metres - center) / width) ** 2));
  const near = Math.max(...pins.map(center => 0.64 * envelope(center, 42)));
  const turning = turns.reduce((slow, { metres: center, angle }) =>
    Math.max(slow, 0.77 * clamp((angle - 0.12) / 1.45, 0, 1) * envelope(center, 23)), 0);
  return 1 - Math.max(near, turning);
}

export function speedProfile({ length, turns, rail, lengths }, nearby = []) {
  const pins = nearby.flatMap(point => {
    let closest = 75;
    let metres;
    for (const [i, [x, , z]] of rail.entries()) {
      const d = distance(point, [x, z]);
      if (d < closest) [closest, metres] = [d, lengths[i]];
    }
    return metres === undefined ? [] : [metres];
  });
  const count = Math.max(1, Math.ceil(length / 5));
  const steps = [[0, 0]];
  for (let i = 1; i <= count; i++) {
    const metres = length * i / count;
    const speed = speedAt(metres - length / count / 2, length, turns, pins);
    steps.push([steps.at(-1)[0] + length / count / speed, i / count]);
  }
  const times = steps.map(([time]) => time);
  return { seconds: clamp(times.at(-1) / 135, 5, 23),
    progress: u => atDistance(steps, times, u * times.at(-1))[1] };
}

export function arrivalOrbit(eye, center) {
  const [x, y, z] = center;
  const start = Math.atan2(eye[2] - z, eye[0] - x);
  const sweep = 0.95;
  const inner = Math.hypot(eye[0] - x, eye[2] - z);
  const outer = Math.max(105, inner);
  const point = (angle, radius) => [x + radius * Math.cos(angle), z + radius * Math.sin(angle)];
  const angles = [start, start + sweep];
  const quadrant = Math.PI / 2;
  const cardinal = Math.ceil(start / quadrant) * quadrant;
  if (cardinal < start + sweep) angles.push(cardinal);
  const [left, top, right, bottom] = extent(angles.flatMap(angle => [point(angle, inner), point(angle, outer)]));
  let altitude = Math.max(y + 26, eye[1]);
  for (const [height, ring] of map.buildings) {
    const [a, b, c, d] = extent(ring);
    if (c < left - 2 || a > right + 2 || d < top - 2 || b > bottom + 2) continue;
    const roof = height + Math.max(0.25, terrainHeight(...ring[0]));
    altitude = Math.max(altitude, roof + 24);
  }
  return u => {
    const climb = smoothstep(clamp(u / 0.42, 0, 1));
    const sweepProgress = smoothstep(clamp((u - 0.42) / 0.58, 0, 1));
    const [ex, ez] = sweepProgress === 0 ? [eye[0], eye[2]]
      : point(start + sweep * sweepProgress, inner + (outer - inner) * sweepProgress);
    return [ex, eye[1] + (altitude - eye[1]) * climb, ez];
  };
}
