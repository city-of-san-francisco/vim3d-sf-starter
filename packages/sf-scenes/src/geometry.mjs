const radians = degrees => degrees * Math.PI / 180;
const semiMajor = 6378137;
const eccentricitySquared = 0.0066943799901413165;

function onEllipsoid([longitude, latitude]) {
  const lon = radians(longitude), lat = radians(latitude);
  const radius = semiMajor / Math.sqrt(1 - eccentricitySquared * Math.sin(lat) ** 2);
  return [radius * Math.cos(lat) * Math.cos(lon), radius * Math.cos(lat) * Math.sin(lon),
    radius * (1 - eccentricitySquared) * Math.sin(lat)];
}

export function localProjection(origin) {
  const [lon, lat] = origin.map(radians);
  const [x0, y0, z0] = onEllipsoid(origin);
  const eastAxis = [-Math.sin(lon), Math.cos(lon), 0];
  const northAxis = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const polarRatio = 1 - eccentricitySquared;
  return {
    eastNorth(coordinate) {
      const [x, y, z] = onEllipsoid(coordinate);
      const dx = x - x0, dy = y - y0, dz = z - z0;
      return [-dx * Math.sin(lon) + dy * Math.cos(lon),
        -Math.sin(lat) * (dx * Math.cos(lon) + dy * Math.sin(lon)) + dz * Math.cos(lat)];
    },
    scene([east, north]) {
      return [east, -north];
    },
    wgs84([sceneX, sceneZ]) {
      const tangent = [x0, y0, z0].map((value, i) => value + sceneX * eastAxis[i] - sceneZ * northAxis[i]);
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] / polarRatio;
      const a = dot(up, up), b = 2 * dot(tangent, up), c = dot(tangent, tangent) - semiMajor ** 2;
      // Intersect the local vertical with the ellipsoid, choosing the root nearest the venue.
      const offset = -2 * c / (b + Math.sqrt(b ** 2 - 4 * a * c));
      const [x, y, z] = tangent.map((value, i) => value + offset * up[i]);
      return [Math.atan2(y, x), Math.atan2(z / polarRatio, Math.hypot(x, y))].map(angle => angle * 180 / Math.PI);
    },
  };
}

export function extent(points) {
  return points.reduce(([minX, minY, maxX, maxY], [x, y]) =>
    [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)],
  [Infinity, Infinity, -Infinity, -Infinity]);
}

export function clipSegment(a, b, [minX, minY, maxX, maxY]) {
  let start = 0, end = 1;
  for (const [axis, min, max] of [[0, minX, maxX], [1, minY, maxY]]) {
    const d = b[axis] - a[axis];
    if (d === 0) {
      if (a[axis] < min || a[axis] > max) return null;
      continue;
    }
    const t1 = (min - a[axis]) / d, t2 = (max - a[axis]) / d;
    start = Math.max(start, Math.min(t1, t2));
    end = Math.min(end, Math.max(t1, t2));
    if (start >= end) return null;
  }
  return [start, end].map(t => a.map((value, axis) => value + t * (b[axis] - value)));
}

export function clipRing(ring, [minX, minY, maxX, maxY]) {
  for (const [axis, boundary, sign] of [[0, minX, 1], [0, maxX, -1], [1, minY, 1], [1, maxY, -1]]) {
    const clipped = [];
    const inside = point => sign * (point[axis] - boundary) >= 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[i];
      if (inside(a) !== inside(b)) {
        const t = (boundary - a[axis]) / (b[axis] - a[axis]);
        clipped.push(a.map((value, dim) => dim === axis ? boundary : value + t * (b[dim] - value)));
      }
      if (inside(b)) clipped.push(b);
    }
    ring = clipped;
  }
  return ring;
}

export function scanline(rings, y) {
  const intersections = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      if ((ay > y) !== (by > y)) intersections.push(ax + (y - ay) * (bx - ax) / (by - ay));
    }
  }
  intersections.sort((a, b) => a - b);
  const spans = [];
  for (let i = 1; i < intersections.length; i += 2) spans.push([intersections[i - 1], intersections[i]]);
  return spans;
}
