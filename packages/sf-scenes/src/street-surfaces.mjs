import { clipSegment, extent } from './geometry.mjs';
import { openRing, ringArea } from './meshes.mjs';

export function streetWidth({ streetWidthsM, classWidthsM, widthM }, source, properties) {
  return streetWidthsM?.[properties[source.name]] ?? classWidthsM?.[properties[source.streetClass]] ?? widthM;
}

export function streetSurfaces({ geometry: { type, coordinates }, properties }, source, options, projection, bounds) {
  if (!['LineString', 'MultiLineString'].includes(type)) throw new Error(`Expected lines, received ${type}`);
  const width = streetWidth(options, source, properties);
  if (!Number.isFinite(width) || width <= 0) throw new Error(`Invalid street width: ${width}`);
  const lines = type === 'LineString' ? [coordinates] : coordinates;
  return lines.flatMap((line, i) => {
    const points = line.map(projection.eastNorth);
    return points.slice(1).flatMap((b, j) => {
      const segment = clipSegment(points[j], b, bounds);
      if (!segment) return [];
      const [[ax, ay], [bx, by]] = segment;
      const dx = bx - ax, dy = by - ay;
      const length = Math.hypot(dx, dy);
      if (length < 0.05) return [];
      const x = -dy / length * width / 2, y = dx / length * width / 2;
      return [{
        ring: [[ax + x, ay + y], [bx + x, by + y], [bx - x, by - y], [ax - x, ay - y]].map(projection.scene),
        center: [(ax + bx) / 2, (ay + by) / 2],
        part: i + 1, count: lines.length, segment: j + 1,
      }];
    });
  });
}

export const surfaceFootprint = ring => ({ ring, bounds: extent(ring) });

const hasArea = ring => ring.length >= 3 && Math.abs(ringArea(ring)) > 1e-8;

function splitConvex(ring, a, b, orientation) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const scale = orientation / Math.hypot(dx, dz);
  const distance = ([x, z]) => {
    const d = scale * (dx * (z - a[1]) - dz * (x - a[0]));
    return Math.abs(d) < 1e-7 ? 0 : d;
  };
  const inside = [], outside = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const d = distance(p), e = distance(q);
    if (d >= 0) inside.push(p);
    if (d <= 0) outside.push(p);
    if (d * e < 0) {
      const point = p.map((value, axis) => value + (q[axis] - value) * d / (d - e));
      inside.push(point);
      outside.push(point);
    }
  }
  return [openRing(inside), openRing(outside)];
}

function subtractConvex(subject, cutter) {
  const outside = [];
  const orientation = Math.sign(ringArea(cutter));
  let overlap = subject;
  for (let i = 0; i < cutter.length; i++) {
    const [inside, piece] = splitConvex(overlap, cutter[i], cutter[(i + 1) % cutter.length], orientation);
    if (!hasArea(inside)) return [subject];
    if (hasArea(piece)) outside.push(piece);
    overlap = inside;
  }
  return outside;
}

export function uncoveredSurface(ring, footprints) {
  const [west, south, east, north] = extent(ring);
  const cutters = footprints.filter(({ bounds: [w, s, e, n] }) =>
    w < east && s < north && e > west && n > south);
  let pieces = [ring];
  for (const { ring: cutter } of cutters) pieces = pieces.flatMap(piece => subtractConvex(piece, cutter));
  return pieces.map(piece => [piece]);
}
