import { extent } from '../geometry.mjs';
import { boundsQuery, boundsTree } from './mesh-index.mjs';

const epsilon = 1e-8;
const edges = ring => ring.map((point, i) => [point, ring[(i + 1) % ring.length]]);
const overlaps = ([x0, x1, z0, z1], [a0, a1, b0, b1]) =>
  x0 <= a1 + epsilon && x1 >= a0 - epsilon && z0 <= b1 + epsilon && z1 >= b0 - epsilon;
const sign = (a, b, c) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const cross = dx * (c[1] - a[1]) - dz * (c[0] - a[0]);
  return Math.abs(cross) <= epsilon * Math.hypot(dx, dz) ? 0 : Math.sign(cross);
};
const boundsOf = points => {
  const [x0, z0, x1, z1] = extent(points);
  return [x0, x1, z0, z1];
};
const intersects = ([a, b], [c, d]) => overlaps(boundsOf([a, b]), boundsOf([c, d]))
  && sign(a, b, c) * sign(a, b, d) <= 0 && sign(c, d, a) * sign(c, d, b) <= 0;

function inRing([x, z], border) {
  let inside = false;
  for (const [[ax, az], [bx, bz]] of border) {
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}
const contains = (polygon, point) => inRing(point, polygon.borders[0])
  && !polygon.borders.slice(1).some(ring => inRing(point, ring));
const polygon = rings => ({ bounds: boundsOf(rings[0]), borders: rings.map(edges), point: rings[0][0] });

function polygonsOverlap(a, b) {
  return overlaps(a.bounds, b.bounds) && (contains(a, b.point) || contains(b, a.point)
    || a.borders.some(ring => b.borders.some(border => ring.some(edge => border.some(other => intersects(edge, other))))));
}

function pointDistance([x, z], [[ax, az], [bx, bz]]) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz) || 0));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

function roadContacts(road, curve, clearance) {
  const features = [];
  if (road) {
    const { primitive, positions, indices } = road;
    if (primitive !== 'mesh' || !Array.isArray(positions) || positions.length % 3
      || !positions.every(Number.isFinite) || (indices && (!Array.isArray(indices)
        || !indices.every(i => Number.isSafeInteger(i) && i >= 0 && i < positions.length / 3)))) {
      throw new Error('Lot road input must be a triangle mesh');
    }
    const order = indices ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
    if (order.length % 3) throw new Error('Lot road input must contain full triangles');
    for (let i = 0; i < order.length; i += 3) {
      const shape = polygon([order.slice(i, i + 3).map(at => [positions[3 * at], positions[3 * at + 2]])]);
      features.push({ bounds: shape.bounds, hits: candidate => polygonsOverlap(candidate, shape) });
    }
  }
  if (clearance > 0) {
    const path = curve.vertices.map(([x, , z]) => [x, z]);
    for (let i = 1; i < path.length; i++) {
      const line = [path[i - 1], path[i]];
      const bounds = boundsOf(line).map((x, i) => x + (i % 2 ? clearance : -clearance));
      features.push({ bounds, hits: shape => overlaps(bounds, shape.bounds) && (
        line.some(point => contains(shape, point)) || shape.borders.some(border => border.some(edge =>
          intersects(line, edge) || line.some(point => pointDistance(point, edge) <= clearance)
          || edge.some(point => pointDistance(point, line) <= clearance)))) });
    }
  }
  return boundsTree(features);
}

export function lotCollision(road, curve, clearance, cellSize) {
  const roads = roadContacts(road, curve, clearance);
  const cells = new Map(), large = [], all = [];
  function keys(bounds) {
    const [x0, x1, z0, z1] = bounds.map((v, i) => Math.floor((v + (i % 2 ? epsilon : -epsilon)) / cellSize));
    if (![x0, x1, z0, z1].every(Number.isSafeInteger) || (x1 - x0 + 1) * (z1 - z0 + 1) > 64) return;
    const result = [];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) result.push(`${x}:${z}`);
    return result;
  }
  return rings => {
    const shape = polygon(rings);
    for (const { hits } of boundsQuery(roads, shape.bounds)) if (hits(shape)) return false;
    const bins = keys(shape.bounds);
    const nearby = bins ? new Set([...large, ...bins.flatMap(key => cells.get(key) ?? [])]) : all;
    for (const lot of nearby) if (polygonsOverlap(shape, lot)) return false;
    all.push(shape);
    if (!bins) large.push(shape);
    else for (const key of bins) {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(shape);
    }
    return true;
  };
}
