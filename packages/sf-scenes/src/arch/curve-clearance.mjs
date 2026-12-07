import { offsetCurve } from './curve-offset.mjs';
import { lerp } from './heightfield.mjs';
import { boundsQuery, boundsTree } from './mesh-index.mjs';

const epsilon = 1e-9;
const cross = (ax, az, bx, bz) => ax * bz - az * bx;
const sameXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) <= epsilon;

function segments({ vertices }) {
  return vertices.slice(1).map((b, i) => {
    const a = vertices[i], dx = b[0] - a[0], dz = b[2] - a[2];
    return { i, a, b, dx, dz, length: Math.hypot(dx, dz),
      bounds: [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])] };
  });
}

function crossing(p, q) {
  const det = cross(p.dx, p.dz, q.dx, q.dz);
  if (Math.abs(det) <= 1e-12 * p.length * q.length) return null;
  const x = q.a[0] - p.a[0], z = q.a[2] - p.a[2];
  const t = cross(x, z, q.dx, q.dz) / det, u = cross(x, z, p.dx, p.dz) / det;
  return t > epsilon && t < 1 - epsilon && u >= -epsilon && u <= 1 + epsilon ? t : null;
}

function interval(value, rate, min, max) {
  if (rate === 0) return min < value && value < max ? [0, 1] : [1, 0];
  const a = (min - value) / rate, b = (max - value) / rate;
  return [Math.max(0, Math.min(a, b)), Math.min(1, Math.max(a, b))];
}

function diskInterval({ a, dx, dz, length }, [x, , z], radius) {
  const px = x - a[0], pz = z - a[2];
  if (!length) return Math.hypot(px, pz) < radius ? [0, 1] : [1, 0];
  const ux = dx / length, uz = dz / length;
  const perpendicular = cross(ux, uz, px, pz);
  const half = Math.sqrt(radius ** 2 - perpendicular ** 2);
  const along = ux * px + uz * pz;
  return [Math.max(0, (along - half) / length), Math.min(1, (along + half) / length)];
}

function insideClearance(p, q, radius) {
  const caps = [diskInterval(p, q.a, radius)];
  if (!q.length) return caps;
  caps.push(diskInterval(p, q.b, radius));
  const ux = q.dx / q.length, uz = q.dz / q.length;
  const x = p.a[0] - q.a[0], z = p.a[2] - q.a[2];
  const along = interval(ux * x + uz * z, ux * p.dx + uz * p.dz, 0, q.length);
  const across = interval(cross(ux, uz, x, z), cross(ux, uz, p.dx, p.dz), -radius, radius);
  return [...caps, [Math.max(along[0], across[0]), Math.min(along[1], across[1])]];
}

function* outsideClearance(blocked) {
  let start = 0;
  for (const [lo, hi] of blocked.sort((a, b) => a[0] - b[0])) {
    if (lo > start + epsilon) yield [start, lo];
    start = Math.max(start, hi);
  }
  if (start < 1 - epsilon) yield [start, 1];
}

export function offsetCurves(curve, distance, miterLimit) {
  const raw = offsetCurve(curve, distance, miterLimit);
  const radius = Math.abs(distance) - epsilon;
  if (!(radius > 0)) return [raw];
  const offsets = segments(raw);
  const offsetIndex = boundsTree(offsets);
  const sourceIndex = boundsTree(segments(curve));
  const pieces = [];
  let points = [];
  const finish = () => {
    if (points.some(point => !sameXZ(point, points[0]))) pieces.push(points);
    points = [];
  };
  for (const p of offsets) {
    const cuts = new Set();
    for (const q of boundsQuery(offsetIndex, p.bounds)) {
      const t = Math.abs(p.i - q.i) > 1 && crossing(p, q);
      if (t) cuts.add(t);
    }
    const blocked = [];
    const expanded = p.bounds.map((n, i) => n + (i % 2 ? radius : -radius));
    for (const q of boundsQuery(sourceIndex, expanded)) {
      for (const range of insideClearance(p, q, radius)) {
        if (range[0] + epsilon < range[1]) blocked.push(range);
      }
    }
    for (const [lo, hi] of outsideClearance(blocked)) {
      const crossings = [...cuts].filter(t => t > lo && t < hi).sort((a, b) => a - b);
      const stops = [lo, ...crossings, hi];
      for (let i = 1; i < stops.length; i++) {
        const from = stops[i - 1], to = stops[i];
        if (from > 0) finish();
        if (p.length && (to - from) * p.length <= 2 * epsilon) continue;
        if (!points.length) points.push(from === 0 ? p.a : lerp(p.a, p.b, from));
        points.push(to === 1 ? p.b : lerp(p.a, p.b, to));
        if (to < 1) finish();
      }
    }
    if (points.length && points.at(-1) !== p.b) finish();
  }
  finish();
  if (pieces.length > 1 && sameXZ(raw.vertices[0], raw.vertices.at(-1))
    && pieces[0][0] === raw.vertices[0] && pieces.at(-1).at(-1) === raw.vertices.at(-1)) {
    pieces[0] = [...pieces.pop(), ...pieces[0].slice(1)];
  }
  return pieces.map(vertices => ({ ...raw, vertices }));
}
