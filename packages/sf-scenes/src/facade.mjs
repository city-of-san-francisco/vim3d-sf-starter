export function wallFrame(start, end, outward = 1) {
  const dx = end[0] - start[0], dz = end[1] - start[1];
  const width = Math.hypot(dx, dz);
  if (!width) return;
  return {
    width, outward,
    point: (u, y, depth) => [
      start[0] + (dx * u + outward * dz * depth) / width,
      y,
      start[1] + (dz * u - outward * dx * depth) / width,
    ],
  };
}

export function facadeLayout(wall, floors, {
  style = 'generic', seed = 0, bayWidthM = style === 'victorian' ? 7.5 : 3, bays,
  columns = style === 'victorian' ? [0.27, 0.73] : [0.5], door = style === 'victorian',
  width = style === 'victorian' ? 0.85 : 1.25, height,
  windowHeightRatio = style === 'victorian' ? 0.63 : 0.48, doorSillM = 0.04,
  facetIndex = 0, mode = 'inset', depth = 0.20,
} = {}) {
  const count = bays ?? Math.max(1, Math.round(wall.width / bayWidthM));
  if (!Number.isSafeInteger(count) || count < 1 || !columns.length || !(windowHeightRatio > 0)
    || !['inset', 'cut'].includes(mode) || !(depth > 0) || !Number.isFinite(depth)
    || !(width > 0) || !Number.isFinite(width) || (height !== undefined && (!(height > 0) || !Number.isFinite(height)))) {
    throw new RangeError('Invalid facade layout');
  }
  const bayWidth = wall.width / count;
  const spacing = Math.min(columns[0], 1 - columns.at(-1),
    ...columns.slice(1).map((column, i) => (column - columns[i]) / 2));
  const halfWidth = Math.min(width / 2, bayWidth * spacing * 0.78);
  const openings = [];
  for (let storey = 0; storey < floors.length - 1; storey++) {
    const storeyHeight = floors[storey + 1] - floors[storey];
    if (storeyHeight <= 0 || halfWidth <= 0) continue;
    for (let bay = 0; bay < count; bay++) {
      const doorColumn = (seed + bay) % columns.length;
      for (const [i, column] of columns.entries()) {
        const isDoor = door && !storey && i === doorColumn;
        const center = (bay + column) * bayWidth;
        const bottom = floors[storey] + (isDoor ? Math.min(doorSillM, storeyHeight * 0.34)
          : storeyHeight * (style === 'victorian' ? 0.27 : 0.31));
        const span = isDoor ? Math.min(2.15, storeyHeight * 0.86) : (height ?? storeyHeight * windowHeightRatio);
        openings.push({
          facetIndex, u: [center - halfWidth, center + halfWidth],
          v: [bottom, Math.min(bottom + span, floors[storey + 1] - storeyHeight * 0.08)],
          depth, mode,
          kind: isDoor ? 'door' : 'window', bay, storey,
          doubleHung: !isDoor && style === 'victorian',
        });
      }
    }
  }
  return openings;
}

function meshBuilder(wall) {
  const mesh = { primitive: 'mesh', positions: [], indices: [] };
  const quad = (...points) => {
    const offset = mesh.positions.length / 3;
    for (const point of points) mesh.positions.push(...wall.point(...point));
    const order = wall.outward === 1 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const index of order) mesh.indices.push(offset + index);
  };
  const panel = (l, r, b, t, z = 0) => {
    if (r > l && t > b) quad([l, b, z], [r, b, z], [r, t, z], [l, t, z]);
  };
  const reveals = (l, r, b, t, back, front = 0) => {
    quad([l, b, front], [l, t, front], [l, t, back], [l, b, back]);
    quad([r, b, back], [r, t, back], [r, t, front], [r, b, front]);
    quad([l, b, back], [r, b, back], [r, b, front], [l, b, front]);
    quad([l, t, front], [r, t, front], [r, t, back], [l, t, back]);
  };
  return { mesh, quad, panel, reveals };
}

export function facadeGeometry(wall, base, top, openings, {
  trimWidthM = 0.045, glazing = true, emitBooleanCutters = false, buildSiding = true,
} = {}) {
  if (!(trimWidthM > 0) || !Number.isFinite(trimWidthM)) {
    throw new RangeError('Facade trim must be a positive finite length');
  }
  const siding = meshBuilder(wall), trim = meshBuilder(wall), infill = meshBuilder(wall);
  const rows = new Map();
  for (const opening of openings) {
    const { u: [l, r], v: [b, t], mode, depth, kind, doubleHung } = opening;
    const cut = mode === 'cut';
    const back = cut ? -depth : 0.005;
    if (cut && buildSiding) {
      if (!rows.has(b)) rows.set(b, { begin: [], end: [] });
      if (!rows.has(t)) rows.set(t, { begin: [], end: [] });
      rows.get(b).begin.push(opening);
      rows.get(t).end.push(opening);
      siding.reveals(r, l, b, t, back);
    }
    const rail = Math.min(trimWidthM, (r - l) / 5, (t - b) / 5);
    const inset = cut ? back * 0.75 : back + Math.min(depth, 0.035);
    trim.panel(l, l + rail, b, t, inset);
    trim.panel(r - rail, r, b, t, inset);
    trim.panel(l + rail, r - rail, b, b + rail, inset);
    trim.panel(l + rail, r - rail, t - rail, t, inset);
    if (doubleHung) {
      const middle = (b + t) / 2;
      trim.panel(l + rail, r - rail, middle - rail / 2, middle + rail / 2, inset);
    }
    if (kind === 'window') {
      const overhang = rail;
      trim.panel(l - overhang, r + overhang, b - rail, b, 0.06);
      trim.quad([l - overhang, b, 0.06], [r + overhang, b, 0.06], [r + overhang, b, 0], [l - overhang, b, 0]);
    }
    if (glazing || kind === 'door') infill.panel(l, r, b, t, back);
  }
  if (buildSiding && !rows.has(top)) rows.set(top, { begin: [], end: [] });
  let bottom = base;
  const active = new Set();
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    let left = 0;
    for (const { u: [l, r] } of [...active].sort((a, b) => a.u[0] - b.u[0])) {
      siding.panel(left, l, bottom, y);
      left = Math.max(left, r);
    }
    siding.panel(left, wall.width, bottom, y);
    for (const opening of rows.get(y).end) active.delete(opening);
    for (const opening of rows.get(y).begin) active.add(opening);
    bottom = y;
  }
  return {
    siding: siding.mesh, trim: trim.mesh, infill: infill.mesh,
    ...(emitBooleanCutters && { cutters: openings.map(({ u: [left, right], v: [bottom, top], depth }) => {
      const cutter = meshBuilder(wall), front = 0.02, rear = -depth - 0.02;
      cutter.panel(left, right, bottom, top, front);
      cutter.quad([right, bottom, rear], [left, bottom, rear], [left, top, rear], [right, top, rear]);
      cutter.reveals(left, right, bottom, top, rear, front);
      return cutter.mesh;
    }) }),
  };
}

function mergeCutters(cutters, left = 0, right = cutters.length) {
  if (right - left === 1) return cutters[left];
  const mid = Math.floor((left + right) / 2);
  return { primitive: 'merge', inputs: { a: mergeCutters(cutters, left, mid), b: mergeCutters(cutters, mid, right) } };
}

export function explicitOpenings(base, cutters) {
  return cutters.length ? {
    primitive: 'openings', floors: 0, mode: 'cut', inputs: { base, cutters: mergeCutters(cutters) },
  } : base;
}
