import { definitionType } from '@fbp/spec';
import { extent } from '../geometry.mjs';
import { shiftMesh } from '../foundation.mjs';
import { geometryBounds, surfaceMesh } from '../meshes.mjs';
import { buildCharacter } from './character.mjs';
import { ARCHETYPES } from './catalog.mjs';
import { buildCorgi, picnicBlanket, picnicCups } from './picnic.mjs';

const archetypes = Object.keys(ARCHETYPES);
const radius = 0.85;
const cellSize = 12;
const defaultAreaPerCharacter = { lawn: 160, path: 75, plaza: 210 };

function seededRandom(seed) {
  let state = 2166136261;
  for (const letter of String(seed)) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ state >>> 15, state | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 0x100000000;
  };
}

function surfaceKind(type, { name, material }) {
  if (type === 'gen:character-lineup' && name === 'studio-floor') return 'plaza';
  if (type === 'geo:parks' || /^park-(?:[^-]|-grass-\d+$)/.test(name)) return 'lawn';
  if (type === 'geo:sidewalks' || /sidewalk|(?:^|[-])(?:path|walk)(?:$|-)/.test(name)) return 'path';
  if (type === 'geo:plaza-surfaces') {
    if (/-gravel-\d+$|curb|planting/.test(name)) return;
    return material === 'grass' || /lawn/.test(name) ? 'lawn' : 'plaza';
  }
  if (/^(?:embarcadero-plaza-concrete-apron|harry-bridges-plaza-base)$/.test(name)) return 'plaza';
}

function walkableTriangles(mesh, kind) {
  let { geometry } = mesh;
  if (geometry?.primitive === 'extrude') {
    geometry = surfaceMesh([geometry.footprint], geometry.base + geometry.height);
  }
  if (!geometry?.positions) return [];
  const { positions } = geometry;
  const indices = geometry.indices ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]].map(id => positions.slice(3 * id, 3 * id + 3));
    const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-6) continue;
    triangles.push({ a, b, c, ux, uz, vx, vz, det, kind, area: Math.abs(det) / 2,
      bounds: extent([a, b, c].map(([x, , z]) => [x, z])) });
  }
  return triangles;
}

function surfaceIndex(triangles) {
  const cells = new Map();
  const large = [];
  for (const triangle of triangles) {
    const [l, b, r, t] = triangle.bounds.map(n => Math.floor(n / cellSize));
    if ((r - l + 1) * (t - b + 1) > 128) {
      large.push(triangle);
      continue;
    }
    for (let x = l; x <= r; x++) for (let z = b; z <= t; z++) {
      const key = `${x}/${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(triangle);
    }
  }
  return (x, z) => {
    let top;
    for (const list of [cells.get(`${Math.floor(x / cellSize)}/${Math.floor(z / cellSize)}`) ?? [], large]) {
      for (const { a, b, c, ux, uz, vx, vz, det, kind } of list) {
        const dx = x - a[0], dz = z - a[2];
        const u = (dx * vz - dz * vx) / det, v = (ux * dz - uz * dx) / det;
        if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
        const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
        if (!top || y > top.y) top = { y, kind };
      }
    }
    return top;
  };
}

function obstacle(type, mesh) {
  const { name, geometry, foundation, boundsMeters } = mesh;
  const footprint = geometry?.footprint ?? geometry?.inputs?.base?.footprint;
  const ring = type === 'gen:character-lineup' ? footprint : foundation?.rings?.[0] ?? footprint;
  if (ring?.length && !(mesh.terrainTopM !== undefined && !foundation)) return { ring, bounds: extent(ring) };
  if (!/^(?:gen:character|geo:buildings|gen:buildings|landmark:)/.test(type)
    && !/^(?:lady-\d+--(?:paint|hedge|stairs)|tree-|park--trunk)/.test(name)) return;
  if (name === 'park--trunk') {
    const { positions } = geometry;
    return Array.from({ length: positions.length / 3 }, (_, i) =>
      ({ bounds: [positions[3 * i], positions[3 * i + 2], positions[3 * i], positions[3 * i + 2]] }));
  }
  const bounds = boundsMeters ?? (geometry?.positions ? geometryBounds(geometry) : undefined);
  if (!bounds) return;
  return { bounds: [bounds.min[0], bounds.min[2], bounds.max[0], bounds.max[2]] };
}

function intersects({ bounds: [l, b, r, t], ring }, [x, z], clearance) {
  if (x < l - clearance || x > r + clearance || z < b - clearance || z > t + clearance) return false;
  if (!ring) return true;
  let inside = false;
  for (const [i, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(i + 1) % ring.length];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
    const dx = bx - ax, dz = bz - az;
    const projection = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
    const u = Math.min(1, Math.max(0, projection));
    if (Math.hypot(x - ax - u * dx, z - az - u * dz) < clearance) return true;
  }
  return inside;
}

function contactHeight(meshes, support) {
  let highest = -Infinity, lowest = Infinity;
  const minY = Math.min(...meshes.map(mesh => mesh.boundsMeters.min[1]));
  for (const { geometry: { positions } } of meshes) {
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] > minY + 0.035) continue;
      const y = support(positions[i], positions[i + 2]);
      if (y === undefined) return;
      const base = y - positions[i + 1];
      highest = Math.max(highest, base);
      lowest = Math.min(lowest, base);
    }
  }
  if (highest - lowest <= 0.16) return highest + 0.005;
}

export function populateCharacters(layers, {
  seed, sampleHeight, maxCharacters = 30, areaPerCharacter = {}, bounds,
  picnicChance = 0.35, dogChance = 0.3, picnicDogs = false,
} = {}) {
  const random = seededRandom(seed);
  const triangles = [], blockers = [];
  for (const { definition, meshes } of layers) {
    const type = definition ? definitionType(definition) : '';
    for (const mesh of meshes) {
      const kind = surfaceKind(type, mesh);
      if (kind) triangles.push(...walkableTriangles(mesh, kind));
      else blockers.push(...[obstacle(type, mesh)].flat().filter(Boolean));
    }
  }
  const sample = surfaceIndex(triangles);
  const support = (x, z) => {
    const top = sample(x, z)?.y;
    if (top !== undefined) return Math.max(top, sampleHeight?.(x, z) ?? -Infinity);
  };
  const groups = new Map();
  const inBounds = ([x, z]) => !bounds || (x >= bounds[0] && z >= bounds[1] && x <= bounds[2] && z <= bounds[3]);
  for (const triangle of triangles) {
    const [l, b, r, t] = triangle.bounds;
    const area = bounds ? triangle.area * (
      Math.max(0, Math.min(r, bounds[2]) - Math.max(l, bounds[0])) / (r - l)
      * Math.max(0, Math.min(t, bounds[3]) - Math.max(b, bounds[1])) / (t - b)
    ) : triangle.area;
    if (!area) continue;
    if (!groups.has(triangle.kind)) groups.set(triangle.kind, { triangles: [], area: 0 });
    const group = groups.get(triangle.kind);
    group.area += area;
    group.triangles.push({ triangle, end: group.area });
  }
  const spawns = [], meshes = [], occupied = [];
  const available = (point, clearance) => inBounds(point) && sample(...point)
    && !blockers.some(blocker => intersects(blocker, point, clearance))
    && !occupied.some(({ point: [x, z], radius }) => Math.hypot(point[0] - x, point[1] - z) < clearance + radius);
  function add(point, pose, yaw, kind, topOffset = 0) {
    if (spawns.length >= maxCharacters || !available(point, radius)) return false;
    const id = `ped-${spawns.length + 1}`;
    const [x, z] = point;
    const body = pose === 'dog' ? buildCorgi({ id, position: [x, 0, z], yawDeg: yaw }) : buildCharacter({
      id, position: point, yawDeg: yaw, pose, archetype: archetypes[Math.floor(random() * archetypes.length)],
      accessory: 'none', backpack: 'none', hat: 'none',
    }).meshes;
    const baseY = contactHeight(body, support);
    if (baseY === undefined) return false;
    meshes.push(...body.map(mesh => shiftMesh(mesh, baseY + topOffset)));
    spawns.push({ id, point, baseY: baseY + topOffset, pose, kind });
    occupied.push({ point, radius });
    return true;
  }
  for (const [kind, group] of groups) {
    const quota = Math.min(Math.ceil(maxCharacters / groups.size),
      Math.ceil(group.area / (areaPerCharacter[kind] ?? defaultAreaPerCharacter[kind])));
    const start = spawns.length;
    for (let attempt = 0; attempt < quota * 40 && spawns.length - start < quota && spawns.length < maxCharacters; attempt++) {
      const pick = random() * group.area;
      let lo = 0, hi = group.triangles.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (pick < group.triangles[mid].end) hi = mid;
        else lo = mid + 1;
      }
      const { a, b, c } = group.triangles[lo].triangle;
      const u = Math.sqrt(random()), v = random();
      const point = [0, 2].map(i => a[i] * (1 - u) + b[i] * u * (1 - v) + c[i] * u * v);
      if (!inBounds(point) || sample(...point)?.kind !== kind) continue;
      const [x, z] = point, yaw = random() * 360;
      if (kind === 'lawn' && spawns.length - start + 1 < quota && spawns.length + 1 < maxCharacters
        && random() < picnicChance && available(point, 2.1)
        && [-1.75, 1.75].every(dx => [-1.15, 1.15].every(dz => sample(x + dx, z + dz)?.kind === 'lawn'))
        && add([x - 0.9, z], 'picnic-seat', 65, kind, 0.028)) {
        add([x + 0.9, z], 'picnic-seat', -65, kind, 0.028);
        const height = (x, z) => support(x, z) ?? support(...point);
        meshes.push(...picnicBlanket({ id: `mat-${spawns.length}`, x, z, height }),
          ...picnicCups({ id: `cups-${spawns.length}`, positions: [[x - 0.35, z + 0.58], [x + 0.4, z + 0.54]], height }));
        occupied.push({ point, radius: 2.1 });
        if (picnicDogs && spawns.length - start < quota) {
          const dog = [x + 2.5, z + 2];
          if (sample(...dog)?.kind === kind) add(dog, 'dog', yaw, kind);
        }
      } else if (kind === 'plaza') {
        if (add(point, 'idle', yaw, kind) && spawns.length - start < quota) {
          const radians = yaw * Math.PI / 180;
          const companion = [x + Math.sin(radians) * 1.9, z + Math.cos(radians) * 1.9];
          if (sample(...companion)?.kind === kind) add(companion, 'look-up', yaw + 180, kind);
        }
      } else {
        add(point, kind === 'path' ? (random() < 0.35 ? 'jog-stride' : 'walk')
          : (random() < dogChance ? 'dog' : 'picnic-seat'), yaw, kind);
      }
    }
  }
  return { meshes, spawns };
}
