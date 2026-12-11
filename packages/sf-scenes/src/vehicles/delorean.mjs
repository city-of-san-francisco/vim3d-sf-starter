const lerp = (a, b, t) => a + (b - a) * t;
const pointBetween = (a, b, t) => a.map((value, i) => lerp(value, b[i], t));

export function buildDelorean(add, { b, halfW, y0, hood, belt, deck, top, zR, zF, zr0, zr1, zf1, zf0, bx, tx,
  frontZ, rearZ, roof }, { box, loftPoints, quadSlab, strut, orient }) {
  const rearFace = zR + 0.035, frontFace = zF - 0.045;
  const rearW = halfW * b.tailTaper, frontW = halfW * b.noseTaper;
  const profile = [[rearFace, rearW, deck], [zr0, halfW - 0.015, deck],
    [zf0, halfW - 0.015, belt], [frontFace, frontW, hood]];
  const arch = (z, r) => {
    const opening = r * 1.11;
    const angleAtSill = Math.asin((y0 - r) / opening);
    return Array.from({ length: 7 }, (_, i) => {
      const a = lerp(Math.PI - angleAtSill, angleAtSill, i / 6);
      return [z + opening * Math.cos(a), r + opening * Math.sin(a)];
    });
  };
  const arches = [arch(rearZ, b.wheelRadiusM * (b.rearWheelScale ?? 1)), arch(frontZ, b.wheelRadiusM)];
  const sample = (rows, z, column) => {
    const i = rows.findIndex(row => row[0] >= z);
    if (i <= 0) return rows[i === 0 ? 0 : rows.length - 1][column];
    const [a, c] = [rows[i - 1], rows[i]];
    return lerp(a[column], c[column], (z - a[0]) / (c[0] - a[0]));
  };
  const floorAt = z => {
    const opening = arches.find(points => z >= points[0][0] && z <= points.at(-1)[0]);
    return opening ? sample(opening, z, 1) : y0;
  };
  const widthAt = z => sample(profile, z, 1);
  const zRows = [...new Set([...profile.map(([z]) => z), ...arches.flat().map(([z]) => z), zr0 + 0.012])]
    .filter(z => z >= rearFace && z <= frontFace).sort((a, c) => a - c);
  const shell = zRows.map(z => {
    const w = widthAt(z);
    const shoulder = sample(profile, z, 2);
    const floor = Math.min(floorAt(z), shoulder - 0.045);
    const cabinFloor = z > zr0 && z <= zf0 ? Math.min(shoulder, Math.max(y0 + 0.10, floor + 0.014)) : shoulder;
    const inner = Math.min(bx, w - 0.068);
    return [[-w, floor, z], [w, floor, z], [w, shoulder, z],
      [inner, cabinFloor, z], [-inner, cabinFloor, z], [-w, shoulder, z]];
  });
  add('paint', loftPoints(shell, true));

  const fascia = (slot, w, h, depth, y, z, x = 0) => add(slot, box(w, h, depth, [x, y, z]));
  fascia('trim', frontW * 2, hood - 0.255, 0.086, (hood + 0.035) / 2, zF - 0.047);
  fascia('trim', frontW * 1.95, 0.132, 0.034, hood - 0.081, frontFace + 0.007);
  fascia('trim', rearW * 2, deck - 0.40, 0.066, (deck - 0.10) / 2, zR + 0.037);
  fascia('vinyl', rearW * 1.92, 0.17, 0.043, deck - 0.145, zR + 0.032);
  fascia('plate', 0.28, 0.069, 0.012, deck - 0.40, zR + 0.006);
  for (const y of [hood - 0.114, hood - 0.080, hood - 0.046]) {
    fascia('vinyl', frontW * 0.83, 0.008, 0.009, y, frontFace + 0.030);
  }
  const badge = (y, z) => {
    const glyphs = [
      [[0, 0], [0, 1], [0.76, 1], [1, 0.73], [1, 0.27], [0.76, 0], [0, 0]],
      [[0, 0], [0, 1], [0.5, 0.50], [1, 1], [1, 0]],
      [[1, 1], [0.24, 1], [0, 0.73], [0, 0.27], [0.24, 0], [1, 0]],
    ];
    for (const [i, glyph] of glyphs.entries()) {
      const points = glyph.map(([x, v]) => [(i - 1) * 0.084 + (x - 0.5) * 0.059, y + (v - 0.5) * 0.041, z]);
      for (let j = 1; j < points.length; j++) add('chrome', strut(points[j - 1], points[j], 0.0045, 3, true));
    }
  };
  badge(hood - 0.080, frontFace + 0.040);
  for (const s of [-1, 1]) {
    for (const k of [0.54, 0.80]) {
      fascia('light', frontW * 0.218, 0.079, 0.012, hood - 0.079, frontFace + 0.032, s * frontW * k);
    }
    fascia('signal', 0.16, 0.053, 0.014, hood - 0.228, zF - 0.007, s * frontW * 0.69);
    for (const offset of [-0.035, 0.035]) {
      fascia('tail', rearW * 0.49, 0.060, 0.016, deck - 0.145 + offset, zR + 0.008, s * rearW * 0.531);
    }
    fascia('signal', rearW * 0.155, 0.130, 0.016, deck - 0.145, zR + 0.008, s * rearW * 0.876);
    add('signal', box(0.007, 0.031, 0.080, [s * (widthAt(frontFace - 0.10) + 0.002), hood - 0.142, frontFace - 0.10]));
    fascia('chrome', 0.125, 0.045, 0.05, deck - 0.46, zR + 0.045, s * rearW * 0.61);
  }

  const panel = (slot, quad, outward, options = {}) =>
    add(slot, quadSlab(quad, outward, { thickness: 0.004, compact: true, ...options }));
  const onQuad = ([a, c, d, e], u, v) => pointBetween(pointBetween(a, c, u), pointBetween(e, d, u), v);
  const glaze = (quad, outward, inset = [0.06, 0.94], rise = [0.10, 0.90], recess = 0) => {
    const at = (u, v) => onQuad(quad, u, v);
    const opening = [at(inset[0], rise[0]), at(inset[1], rise[0]), at(inset[1], rise[1]), at(inset[0], rise[1])];
    const drop = ([x, y, z]) => [x, y - recess, z];
    const insetOpening = opening.map(drop);
    const positions = [
      ...[...quad.map(drop), ...insetOpening].flatMap(p => p.map((value, i) => value - 0.002 * outward[i])),
      ...[...quad, ...opening].flatMap(p => p.map((value, i) => value + 0.005 * outward[i])),
    ];
    const indices = [];
    const face = (i, j, k, l) => indices.push(i, j, k, i, k, l);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(j, i, i + 4, j + 4);
      face(i + 8, j + 8, j + 12, i + 12);
      face(i, j, j + 8, i + 8);
      face(j + 4, i + 4, i + 12, j + 12);
    }
    add('trim', orient({ primitive: 'mesh', positions, indices }));
    panel('glass', insetOpening, outward);
  };
  const roofY = top - 0.004;
  const cross = (w, y, z) => [[-w, y, z], [w, y, z]];
  const rearBase = cross(bx, deck, zr0);
  const rearRoof = cross(tx, roofY, zr1);
  const frontRoof = cross(tx, roofY, zf1);
  const frontBase = cross(bx, belt, zf0);
  const upper = (bottom, high) => [...bottom, ...[...high].reverse()];
  const roofQuad = upper(rearRoof, frontRoof);
  panel(roof === 'vinyl' ? 'vinyl' : 'paint', roofQuad, [0, 1, 0]);
  glaze(upper(frontBase, frontRoof), [0, 0, 1]);
  const hatch = upper(rearBase, rearRoof);
  const backlightInset = 0.035;
  glaze(hatch, [0, 0, -1], [0.05, 0.95], [0.05, 0.95], backlightInset);
  for (let i = 0; i < 6; i++) {
    const low = 0.080 + i * 0.145;
    const high = low + 0.11;
    const rise = (roofY - deck) * (high - low);
    const section = u => {
      const [ax, ay, az] = onQuad(hatch, u, low);
      const [cx, cy, cz] = onQuad(hatch, u, high);
      return [[ax, ay - 0.008, az], [cx, cy - Math.max(0.012, rise), cz], [ax, ay - 0.020, az]];
    };
    add('trim', loftPoints([section(0.076), section(0.924)], true));
  }

  for (const [index, s] of [-1, 1].entries()) {
    const outward = [s, 0, 0];
    const rear = rearBase[index], high = rearRoof[index], front = frontBase[index], brow = frontRoof[index];
    const pillarFoot = pointBetween(rear, front, 0.58);
    const pillarTop = pointBetween(high, brow, 0.045);
    const quarterBase = pointBetween(rear, pillarFoot, 0.27);
    const quarterTop = pointBetween(rear, high, 0.27);
    panel('paint', [rear, quarterBase, pointBetween(quarterBase, quarterTop, 0.99), quarterTop], outward);
    glaze([quarterBase, pillarFoot, pillarTop, quarterTop], outward, [0.10, 0.79], [0.14, 0.86]);
    const door = [pillarFoot, front, brow, pillarTop];
    glaze(door, outward, [0.055, 0.94], [0.13, 0.91]);
    const tollWindow = [[0.19, 0.14], [0.28, 0.23], [0.75, 0.23], [0.85, 0.14]];
    add('trim', loftPoints(tollWindow.map(([u, v]) => [
      [-0.002, v], [0.008, v + 0.007], [-0.002, v + 0.014],
    ].map(([dx, height]) => {
      const [x, y, z] = onQuad(door, u, height);
      return [x + s * dx, y, z];
    })), true));
    panel('trim', roofQuad, [0, 1, 0], { u: s < 0 ? [0.29, 0.30] : [0.70, 0.71],
      v: [0.08, 0.94], thickness: 0.0045 });
    const line = (z, ratio) => {
      const y = lerp(deck, belt, (z - zr0) / (zf0 - zr0));
      return [s * (widthAt(z) + 0.005), lerp(y0, y, ratio), z];
    };
    const doorZ = pillarFoot[2];
    const doorFront = zf0 - (zf0 - zr0) * 0.12;
    const doorSill = [line(doorZ + 0.09, 0.28), line(doorFront - 0.13, 0.28)];
    for (const [a, c] of [[line(doorZ, 0.97), doorSill[0]], doorSill, [doorSill[1], line(doorFront, 0.98)]]) {
      add('trim', strut(a, c, 0.008, 4, true));
    }
    for (const [a, c] of [[rearFace, arches[0][0][0]], [arches[0].at(-1)[0], arches[1][0][0]],
      [arches[1].at(-1)[0], frontFace]]) {
      if (c > a) {
        const cuts = [a, ...profile.map(([z]) => z).filter(z => z > a && z < c), c];
        const sections = cuts.map(z => {
          const inner = s * (widthAt(z) - 0.003), outer = s * (widthAt(z) + 0.005);
          return [[inner, y0, z], [outer, y0, z], [outer, y0 + 0.066, z], [inner, y0 + 0.066, z]];
        });
        add('trim', loftPoints(sections, true));
      }
    }
    const rubRow = z => [s * (widthAt(z) - 0.006), lerp(y0, sample(profile, z, 2), 0.79), z];
    for (let j = 1; j < profile.length; j++) {
      add('trim', strut(rubRow(profile[j - 1][0]), rubRow(profile[j][0]), 0.014, 4, true));
    }
    add('trim', box(0.02, 0.027, 0.12, line(doorZ + 0.16, 0.84)));
    add('trim', box(0.088, 0.067, 0.165, [s * (halfW - 0.050), belt + 0.04, zf0 - 0.24]));
  }

  const floor = y0 + 0.14;
  add('cabinLight', box(0.16, 0.012, 0.083, [0, roofY - 0.008, lerp(zr1, zf1, 0.84)]));
  add('interior', box(bx * 1.80, 0.05, (zf0 - zr0) * 0.50, [0, floor, (zr1 + zf1) / 2]));
  add('trim', box(bx * 1.82, 0.11, (zf0 - zf1) * 0.63, [0, belt - 0.042, lerp(zf1, zf0, 0.68)]));
  add('trim', box(0.20, 0.22, (zf0 - zr1) * 0.7, [0, floor + 0.15, lerp(zr1, zf0, 0.48)]));
  for (const s of [-1, 1]) {
    const x = s * bx * 0.47;
    const z = lerp(zr1, zf1, 0.42);
    add('seatLight', box(0.40, 0.09, 0.36, [x, floor + 0.12, z + 0.12]));
    add('seat', box(0.39, 0.40, 0.12, [x, floor + 0.32, z - 0.09], [-12, 0, 0]));
    add('seatLight', box(0.22, 0.11, 0.10, [x, floor + 0.54, z - 0.14]));
  }
  const wheelCenter = [bx * 0.47, belt + 0.040, lerp(zf1, zf0, 0.35)];
  const ring = Array.from({ length: 9 }, (_, i) => {
    const a = i / 8 * 2 * Math.PI;
    const point = (radial, depth) => [wheelCenter[0] + 0.127 * radial * Math.cos(a),
      wheelCenter[1] + 0.108 * radial * Math.sin(a), wheelCenter[2] - 0.05 * radial * Math.sin(a) + depth];
    return [point(0.83, -0.008), point(1, -0.008), point(1, 0.008), point(0.83, 0.008)];
  });
  add('trim', loftPoints(ring, true));
  add('trim', strut(ring[0][0], ring[4][0], 0.014, 4, true));
}
