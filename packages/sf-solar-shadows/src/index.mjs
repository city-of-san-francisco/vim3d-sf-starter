function boundsOf(ring) {
  return ring.reduce(([west, south, east, north], [x, z]) =>
    [Math.min(west, x), Math.min(south, z), Math.max(east, x), Math.max(north, z)],
  [Infinity, Infinity, -Infinity, -Infinity]);
}

export function prism(rings, base, height) {
  return { rings, base, top: base + height, bounds: boundsOf(rings[0]) };
}

function contains(rings, x, z) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) inside = !inside;
    }
  }
  return inside;
}

function hitsFootprint(rings, x, z, dx, dz, start, end) {
  if (contains(rings, x + start * dx, z + start * dz)) return true;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const ex = bx - ax, ez = bz - az;
      const cross = dx * ez - dz * ex;
      if (Math.abs(cross) < 1e-12) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / cross;
      const u = ((ax - x) * dz - (az - z) * dx) / cross;
      if (start <= t && t <= end && u >= 0 && u <= 1) return true;
    }
  }
  return false;
}

export function shadowTest(buildings, [dx, dy, dz], y, [west, south, east, north]) {
  if (dy <= 0) throw new Error('Shadow casting requires the sun above the horizon');
  const candidates = [];
  for (const { rings, base, top, bounds: [a, b, c, d] } of buildings) {
    if (top <= y) continue;
    const start = Math.max(0, (base - y) / dy), end = (top - y) / dy;
    const minX = a - dx * (dx < 0 ? start : end), maxX = c - dx * (dx < 0 ? end : start);
    const minZ = b - dz * (dz < 0 ? start : end), maxZ = d - dz * (dz < 0 ? end : start);
    if (minX <= east && west <= maxX && minZ <= north && south <= maxZ) {
      candidates.push({ bounds: [minX, minZ, maxX, maxZ], rings, start, end });
    }
  }
  return ([x, z]) => candidates.some(({ bounds: [a, b, c, d], rings, start, end }) =>
    a <= x && x <= c && b <= z && z <= d && hitsFootprint(rings, x, z, dx, dz, start, end));
}
