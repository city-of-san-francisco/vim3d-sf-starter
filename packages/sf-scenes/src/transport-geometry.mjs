const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mesh = (name, geometry, color, roughness = 0.85, metalness = 0) =>
  ({ name, geometry, color, roughness, metalness });
const emptyMesh = () => ({ primitive: 'mesh', positions: [], indices: [] });
function append(target, part) {
  const start = target.positions.length / 3;
  target.positions.push(...part.positions);
  target.indices.push(...part.indices.map(i => i + start));
}
export const box = (name, center, base, size, color, yaw = 0, finish = {}) =>
  ({ name, center, base, size, color, yaw, ...finish });

export function stationLine(points) {
  const sections = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], span = distance(a, b);
    if (span < 1e-5) continue;
    sections.push({ a, b, start: length, span });
    length += span;
  }
  if (!length) throw new Error('Transport path needs at least two distinct points');
  function at(station) {
    let lo = 0, hi = sections.length;
    while (lo + 1 < hi) {
      const i = (lo + hi) >> 1;
      if (sections[i].start <= station) lo = i;
      else hi = i;
    }
    const { a, b, start, span } = sections[lo];
    const t = Math.min(1, Math.max(0, (station - start) / span));
    return a.map((value, axis) => value + (b[axis] - value) * t);
  }
  function pose(station, radius = 1) {
    const a = at(station - radius), b = at(station + radius);
    const span = distance(a, b);
    const dx = (b[0] - a[0]) / span, dz = (b[1] - a[1]) / span;
    return { center: at(station), normal: [-dz, dx], yaw: Math.atan2(dx, dz) };
  }
  function nearest([x, z]) {
    let best = { distance: Infinity };
    for (const { a: [ax, az], b: [bx, bz], start, span } of sections) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (span * span)));
      const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < best.distance) best = { distance: d, station: start + t * span };
    }
    return best;
  }
  return { length, at, pose, nearest, knots: [...sections.map(section => section.start), length] };
}

function stations(length, spacing) {
  const count = Math.ceil(length / spacing);
  return Array.from({ length: count + 1 }, (_, i) => length * i / count);
}

function sweep(path, samples, elevation, left, right, bottom, top) {
  const positions = [], indices = [];
  for (const [i, s] of samples.entries()) {
    const { center: [x, z], normal: [nx, nz] } = path.pose(s);
    const y = elevation(s, x, z);
    for (const [offset, height] of [[left, top], [right, top], [right, bottom], [left, bottom]]) {
      positions.push(x + nx * offset, y + height, z + nz * offset);
    }
    if (i) for (let side = 0; side < 4; side++) {
      const a = (i - 1) * 4 + side, b = (i - 1) * 4 + (side + 1) % 4;
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  const e = positions.length / 3 - 4;
  indices.push(0, 1, 2, 0, 2, 3, e, e + 2, e + 1, e, e + 3, e + 2);
  return { primitive: 'mesh', positions, indices };
}

const curves = (data, project) => data.features
  .filter(feature => feature.geometry.type === 'LineString')
  .map(({ geometry, id, properties }) => ({ id, properties, points: geometry.coordinates.map(project) }));

function mergedPaths(lines) {
  const starts = new Map(lines.map(line => [String(line.points[0]), line]));
  const ends = new Set(lines.map(line => String(line.points.at(-1))));
  const used = new Set();
  return [...lines.filter(line => !ends.has(String(line.points[0]))), ...lines].flatMap(line => {
    if (used.has(line)) return [];
    const points = [...line.points];
    for (let part = line; part && !used.has(part); part = starts.get(String(points.at(-1)))) {
      used.add(part);
      if (part !== line) points.push(...part.points.slice(1));
    }
    return [{ id: line.id, points }];
  });
}

export function buildViaduct(data, trackPaths, project, terrain, {
  width = 12.8, deckHeight = 10.5, thickness = 1.35, pierSpacing = 24, pierClearance = 3.4,
} = {}) {
  const roads = mergedPaths(curves(data, project).filter(({ properties }) => properties.highway === 'motorway'));
  return roads.flatMap(({ id, points }) => {
    const name = `viaduct-${id}`, path = stationLine(points);
    const samples = path.knots, height = () => deckHeight;
    const band = (suffix, left, right, bottom, top, color) =>
      mesh(`${name}-${suffix}`, sweep(path, samples, height, left, right, bottom, top), color);
    const half = width / 2;
    const meshes = [
      band('deck', half, -half, -thickness, 0, '#a8aaa5'),
      band('asphalt', half - 0.28, -half + 0.28, 0, 0.07, '#62666a'),
    ];
    for (const side of [-1, 1]) {
      const edge = side * (half - 0.22);
      meshes.push(band(`barrier-${side + 2}`, edge + 0.17, edge - 0.17, 0.06, 0.91, '#c2bfb7'),
        band(`edge-line-${side + 2}`, side * (half - 0.75) + 0.06, side * (half - 0.75) - 0.06,
          0.07, 0.082, side < 0 ? '#f4c052' : '#f1eee6'));
    }
    const stripes = emptyMesh();
    for (let center = 4; center < path.length - 4; center += 12) {
      for (const offset of [-width / 6, width / 6]) {
        append(stripes, sweep(path, [center - 2, center + 2], height, offset + 0.055, offset - 0.055, 0.07, 0.084));
      }
    }
    if (stripes.indices.length) meshes.push(mesh(`${name}-stripes`, stripes, '#ece8e0'));
    for (let s = pierSpacing / 2; s < path.length; s += pierSpacing) {
      const { center: [x, z], normal: [nx, nz], yaw } = path.pose(s);
      for (const offset of [-half * 0.67, half * 0.67]) {
        const center = [x + offset * nx, z + offset * nz];
        if (trackPaths.some(track => track.path.nearest(center).distance < pierClearance)) continue;
        const y = (terrain(...center) ?? 0) - 0.2;
        if (y >= deckHeight - thickness) continue;
        meshes.push(box(`${name}-pier-${meshes.length}`, center, y,
          [1.65, deckHeight - thickness - y, 2.2], '#a4a49e', yaw));
      }
    }
    return meshes;
  });
}

export function buildTracks(data, project, terrain, {
  direction = 'south', gauge = 1.435, bedWidth = 3.35, sleeperSpacing = 0.62, grade,
} = {}) {
  const lines = curves(data, project).filter(({ properties }) => properties.railway === 'rail');
  return lines.map(({ id, properties, points }) => {
    if ((points[0][1] < points.at(-1)[1]) !== (direction === 'south')) points.reverse();
    const path = stationLine(points);
    const name = `track-${id}`;
    const elevation = (s, x, z) => grade ? grade[0] + (grade[1] - grade[0]) * s / path.length : (terrain(x, z) ?? 0) + 0.14;
    const samples = [...new Set([...path.knots, ...stations(path.length, 4)])].sort((a, b) => a - b);
    const bed = mesh(`${name}-ballast`, sweep(path, samples, elevation, bedWidth / 2, -bedWidth / 2,
      -0.5, -0.02), '#918475');
    const rails = [gauge / 2, -gauge / 2].map((offset, i) =>
      mesh(`${name}-rail-${i + 1}`, sweep(path, samples, elevation, offset + 0.044, offset - 0.044,
        0.045, 0.17), '#a8a39a', 0.26, 0.55));
    const ties = emptyMesh();
    for (let s = sleeperSpacing / 2; s + 0.13 < path.length; s += sleeperSpacing) {
      const tie = sweep(path, [s - 0.13, s + 0.13], elevation, 1.28, -1.28, -0.035, 0.067);
      append(ties, tie);
    }
    return { points, path, elevation, id: properties['railway:track_ref'] ?? id, meshes: [
      bed, ...rails, ...(ties.indices.length ? [mesh(`${name}-sleepers`, ties, '#615953')] : []),
    ] };
  });
}
