import { ShapeUtils, Vector2 } from 'three';
import { clipRing, extent } from './geometry.mjs';

export function geometryBounds(geometry) {
  if (geometry.bounds) return geometry.bounds;
  if (geometry.primitive === 'openings') return geometryBounds(geometry.inputs.base);
  if (geometry.primitive === 'extrude' || geometry.primitive === 'stack') {
    const [minX, minZ, maxX, maxZ] = extent(geometry.footprint);
    const height = geometry.primitive === 'stack'
      ? geometry.storeys.reduce((sum, storey) => sum + storey.height, 0) : geometry.height;
    return { min: [minX, geometry.base, minZ], max: [maxX, geometry.base + height, maxZ] };
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [i, coordinate] of geometry.positions.entries()) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], coordinate);
    max[axis] = Math.max(max[axis], coordinate);
  }
  return { min, max };
}

export function ringArea(ring) {
  return ring.reduce((sum, [x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    return sum + x * nz - nx * z;
  }, 0) / 2;
}

export function openRing(ring) {
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const points = ring.filter((point, i) => !i || !same(ring[i - 1], point));
  if (points.length > 1 && same(points[0], points.at(-1))) points.pop();
  return points;
}

export function surfaceMesh([outer, ...holes], y) {
  const positions = [outer, ...holes].flatMap(ring => ring.flatMap(([x, z]) => [x, y, z]));
  const vectors = ring => ring.map(([x, z]) => new Vector2(x, z));
  const indices = ShapeUtils.triangulateShape(vectors(outer), holes.map(vectors)).flatMap(([a, b, c]) => [a, c, b]);
  if (!indices.length) throw new Error('Cannot triangulate footprint');
  return { primitive: 'mesh', positions, indices };
}

export function clippedSurfaceMesh(rings, y, bounds) {
  const mesh = surfaceMesh(rings, y);
  const [minX, minZ, maxX, maxZ] = bounds;
  if (rings.every(ring => ring.every(([x, z]) => minX <= x && x <= maxX && minZ <= z && z <= maxZ))) {
    return mesh;
  }
  return clipSurfaceMesh(mesh, y, bounds);
}

export function clipSurfaceMesh(mesh, y, bounds) {
  const { positions, indices } = mesh;
  const [minX, minZ, maxX, maxZ] = bounds;
  if (positions.every((value, i) => i % 3 === 1 || (i % 3 === 0
    ? minX <= value && value <= maxX : minZ <= value && value <= maxZ))) {
    return { primitive: 'mesh', positions: positions.map((value, i) => i % 3 === 1 ? y : value), indices };
  }
  const clipped = { primitive: 'mesh', positions: [], indices: [] };
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3).map(index => [positions[3 * index], positions[3 * index + 2]]);
    const ring = openRing(clipRing(triangle, bounds));
    if (Math.abs(ringArea(ring)) <= 1e-9) continue;
    const base = clipped.positions.length / 3;
    for (const [x, z] of ring) clipped.positions.push(x, y, z);
    for (let j = 1; j < ring.length - 1; j++) clipped.indices.push(base, base + j, base + j + 1);
  }
  return clipped.indices.length ? clipped : undefined;
}

export function footprintWalls(rings, base, height) {
  const top = base + height;
  const positions = [];
  for (const [index, ring] of rings.entries()) {
    const points = (ringArea(ring) > 0) === (index === 0) ? ring : [...ring].reverse();
    for (const [i, [x, z]] of points.entries()) {
      const [nx, nz] = points[(i + 1) % points.length];
      positions.push(x, base, z, nx, top, nz, nx, base, nz, x, base, z, x, top, z, nx, top, nz);
    }
  }
  return { primitive: 'mesh', positions };
}
