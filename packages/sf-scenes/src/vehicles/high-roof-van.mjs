const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

function loft(rings) {
  const n = rings[0].length;
  const indices = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + (i + 1) % n;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
  }
  const end = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const positions = rings.flat(2);
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(j => positions.slice(3 * j, 3 * j + 3));
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2])
      + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (volume < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return { primitive: 'mesh', positions, indices };
}

export function highRoofVan({ length = 5.90, width = 2, height = 2.60, clearance = 0.34,
  axles = [-1.88, 1.91], radius = 0.35, lift = 0, twoTone = false } = {}) {
  const sx = width / 2, sy = height / 2.60, sz = length / 5.90;
  const parts = [];
  const add = (name, slot, rings) => parts.push({ name, slot, geometry: loft(rings) });
  const slab = (name, slot, points, offset) => add(name, slot, [
    points.map(p => p.map((v, i) => v - offset[i] * 0.4)),
    points.map(p => p.map((v, i) => v + offset[i])),
  ]);
  const cuboid = (name, slot, x, y, z, w, h, d) => add(name, slot, [-1, 1].map(s => [
    [x - w / 2, y - h / 2, z + s * d / 2], [x + w / 2, y - h / 2, z + s * d / 2],
    [x + w / 2, y + h / 2, z + s * d / 2], [x - w / 2, y + h / 2, z + s * d / 2],
  ]));

  // Tail, cargo roof, brow, both ends of the windshield, hood and wrapped nose.
  // Rows are station, roof/hood height, half-width at the belt, and half-width at the upper shoulder.
  const profile = [
    [-2.95, 2.43, 0.89, 0.78], [-2.86, 2.56, 0.97, 0.86], [-2.70, 2.60, 1, 0.90],
    [1.02, 2.60, 1, 0.90], [1.25, 2.54, 0.99, 0.89], [1.51, 2.36, 0.98, 0.87],
    [2.21, 1.43, 0.97, 0.89], [2.59, 1.29, 0.95, 0.86],
    [2.80, 1.14, 0.90, 0.81], [2.92, 0.99, 0.81, 0.74], [2.95, 0.86, 0.73, 0.68],
  ];
  const sectionAt = z => {
    const next = profile.findIndex(row => row[0] >= z - 1e-9);
    if (next <= 0) return profile[next === 0 ? 0 : profile.length - 1];
    const a = profile[next - 1], b = profile[next];
    return lerp(a, b, (z - a[0]) / (b[0] - a[0]));
  };
  const archRadius = radius + 0.07;
  const sill = clearance + lift;
  const wheelOpenings = axles.map(z => {
    const edge = Math.sqrt(Math.max(0, archRadius ** 2 - Math.max(0, sill - radius) ** 2));
    return { z, edge };
  });
  const ring = z => {
    const [, top, w, shoulder] = sectionAt(z / sz);
    const t = top * sy + lift;
    const belt = Math.min(1.14 * sy + lift, t - 0.12 * sy);
    const f = Math.max(sill + Math.max(0, Math.abs(z / sz) - 2.68) * 0.4,
      ...wheelOpenings.map(({ z: axle, edge }) => Math.abs(z - axle) < edge
        ? radius + Math.sqrt(Math.max(0, archRadius ** 2 - (z - axle) ** 2)) : sill));
    const y = Math.min(f, t - 0.13 * sy);
    return [
      [-w * 0.92 * sx, y, z], [w * 0.92 * sx, y, z],
      [w * sx, Math.max(belt, y + 0.02 * sy), z], [shoulder * sx, t - 0.095 * sy, z],
      [(shoulder - 0.085) * sx, t, z], [-(shoulder - 0.085) * sx, t, z],
      [-shoulder * sx, t - 0.095 * sy, z], [-w * sx, Math.max(belt, y + 0.02 * sy), z],
    ];
  };
  const stations = new Set(profile.map(([z]) => z * sz));
  for (const { z, edge } of wheelOpenings) {
    for (const k of [-1.01, -0.995, -0.87, -0.65, -0.33, 0, 0.33, 0.65, 0.87, 0.995, 1.01]) {
      const station = z + k * edge;
      if (Math.abs(station) < length / 2) stations.add(station);
    }
  }
  const hull = [...stations].sort((a, b) => a - b).map(ring);
  add('van-body', 'paint', hull);
  if (twoTone) {
    for (const s of [-1, 1]) {
      add(`rocker-accent-${s}`, 'accent', hull.slice(1, -1).map(section => {
        const [sill, belt] = s > 0 ? [section[1], section[2]] : [section[0], section[7]];
        const lo = lerp(sill, belt, 0.04), hi = lerp(sill, belt, 0.44);
        const out = ([x, y, z]) => [x + s * 0.012, y, z];
        return [lo, out(lo), out(hi), hi];
      }));
    }
  }

  const cap = z => ring(z * sz).slice(4, 6).reverse();
  const [topL, topR] = cap(1.51), [bottomL, bottomR] = cap(2.21);
  const windshield = (u, v) => lerp(lerp(bottomL, bottomR, u), lerp(topL, topR, u), v);
  slab('windshield', 'glass',
    [windshield(0.036, 0.06), windshield(0.964, 0.06), windshield(0.964, 0.93), windshield(0.036, 0.93)],
    [0, 0.012, 0.014]);

  const sidePoint = (s, z, y) => {
    const [bottom, belt, shoulder] = ring(z * sz).slice(1, 4);
    const h = y * sy + lift;
    const [a, b] = h >= belt[1] ? [belt, shoulder] : [bottom, belt];
    const t = (h - a[1]) / (b[1] - a[1]);
    return [s * mix(a[0], b[0], t), h, z * sz];
  };
  for (const s of [-1, 1]) {
    const side = (name, slot, points, thickness = 0.014) => slab(`${name}-${s}`, slot,
      points.map(([z, y]) => sidePoint(s, z, y)), [s * thickness, 0, 0]);
    side('side-window', 'glass', [[0.99, 1.49], [1.45, 1.45], [1.51, 2.18], [1.04, 2.19], [0.96, 2.08]], 0.036);
    side('side-window-return', 'glass', [[1.45, 1.45], [1.98, 1.40], [1.51, 2.18]], 0.036);
    for (const [i, [a, b]] of [[-2.83, -2.70], [-2.70, 1.02], [1.02, 1.51]].entries()) {
      const y = 0.70;
      // Break the protective moulding over the actual wheel openings.
      const cuts = [a, ...wheelOpenings.flatMap(({ z, edge }) => [(z - edge) / sz, (z + edge) / sz])
        .filter(z => z > a && z < b), b].sort((x, y) => x - y);
      for (let j = 1; j < cuts.length; j++) {
        const [lo, hi] = cuts.slice(j - 1, j + 1);
        if (wheelOpenings.some(({ z, edge }) => Math.abs((lo + hi) / 2 * sz - z) < edge)) continue;
        side(`side-trim-${i}-${j}`, 'trim', [[lo, y], [hi, y], [hi, y + 0.18], [lo, y + 0.18]], 0.022);
      }
    }
    for (const [i, z] of [-0.64, 0.93].entries()) {
      for (const [j, [lo, hi]] of [[0.91, 1.14], [1.14, 2.30]].entries()) {
        side(`door-seam-${i}-${j}`, 'trim', [[z, lo], [z + 0.009, lo], [z + 0.009, hi], [z, hi]], 0.01);
      }
      side(`door-handle-${i}`, 'trim', [[z - 0.23, 1.22], [z - 0.07, 1.22],
        [z - 0.07, 1.26], [z - 0.23, 1.26]], 0.025);
    }
    cuboid(`mirror-arm-${s}`, 'trim', s * 1.005 * sx, 1.53 * sy + lift, 1.82 * sz, 0.24 * sx, 0.065, 0.09);
    cuboid(`mirror-${s}`, 'trim', s * 1.132 * sx, 1.60 * sy + lift, 1.83 * sz, 0.14, 0.23, 0.12);

    const lamp = (x, y, z) => [s * x * sx, y * sy + lift, z * sz];
    slab(`headlamp-${s}`, 'light', [lamp(0.49, 0.86, 2.955), lamp(0.73, 0.82, 2.955),
      lamp(0.86, 1.025, 2.815), lamp(0.74, 1.10, 2.815)], [s * 0.018, 0.012, 0.022]);
    cuboid(`tail-lamp-${s}`, 'tail', s * 0.82 * sx, 1.01 * sy + lift, -2.955 * sz, 0.105 * sx, 0.43 * sy, 0.055);
  }
  const bumper = (s, name) => add(name, 'trim', [[2.78, 0.89], [2.93, 0.82], [2.99, 0.70]].map(([z, w]) => [
    [-w * sx, 0.43 * sy + lift, z * sz * s], [w * sx, 0.43 * sy + lift, z * sz * s],
    [(w + 0.025) * sx, 0.68 * sy + lift, z * sz * s], [-(w + 0.025) * sx, 0.68 * sy + lift, z * sz * s],
  ]));
  bumper(1, 'front-bumper');
  bumper(-1, 'rear-bumper');
  cuboid('grille', 'trim', 0, 0.786 * sy + lift, 2.963 * sz, 0.95 * sx, 0.21 * sy, 0.04);
  for (const [i, y] of [0.742, 0.786, 0.830].entries()) {
    cuboid(`grille-bar-${i}`, 'chrome', 0, y * sy + lift, 2.989 * sz, 0.86 * sx, 0.014 * sy, 0.02);
  }
  cuboid('rear-door-seam', 'trim', 0, 1.50 * sy + lift, -2.956 * sz, 0.014, 1.65 * sy, 0.024);
  return parts;
}
