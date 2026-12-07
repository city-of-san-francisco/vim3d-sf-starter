import { scanline } from './geometry.mjs';
import { arch, circle, discAt, ellipsoid, facadeBox, facadeFrame, facadeSolid, mergedGeometry, prism,
  rectangle, translateRing } from './landmark-shapes.mjs';

const facadeEast = [0.987, -0.160];
const cladding = '#b9b2a3';
const dressedStone = '#dbd0b9';
const limestone = { roughness: 0.82, ior: 1.51 };
const granite = { roughness: 0.67, ior: 1.54 };
const terracotta = { roughness: 0.74, ior: 1.52 };
const concrete = { roughness: 0.87, ior: 1.49 };
const foliage = { roughness: 0.73, ior: 1.43 };
const bronze = { roughness: 0.46, metalness: 0.79 };
const mass = (name, color, geometry, extra) => ({ name, color, geometry, ...extra });
const inset = (outline, u, y, scale) => outline.map(([a, b]) => [u + a * scale, y + b * scale]);

function outlineFrame(rings, [x, z], normal) {
  const [nx, nz] = normal;
  const local = rings.map(ring => ring.map(([px, pz]) => [
    (px - x) * nz - (pz - z) * nx, (px - x) * nx + (pz - z) * nz,
  ]));
  const frontage = scanline(local.map(ring => ring.map(([u, depth]) => [depth, u])), 0);
  if (!frontage.length) throw new Error('Landmark facade anchor does not cross its footprint');
  const depth = Math.max(...frontage.map(([, edge]) => edge));
  return facadeFrame([x + nx * depth, z + nz * depth], normal);
}

function openings(frame, name, color, { u, y, width, spring, height, depth, pointed }) {
  const outer = arch(width + 0.5, spring + 0.20, height + 0.22, pointed);
  const opening = arch(width, spring, height, pointed);
  return [
    mass(`${name}-trim`, dressedStone, facadeSolid(frame, inset(outer, u, y - 0.17, 1), depth + 0.19, depth - 0.02,
      [inset(opening, u, y, 1)]), limestone),
    mass(`${name}-inset`, color, facadeSolid(frame, inset(opening, u, y, 1), depth - 0.04), { roughness: 0.62 }),
  ];
}

export function gothicFront({ rings, anchor, base, height, ground }) {
  const frame = outlineFrame(rings, anchor, facadeEast);
  const [stepX, , stepZ] = frame(0, 0, 7.5);
  const entrance = Math.max(0, (ground.sampleHeight(stepX, stepZ) ?? base) - base);
  const box = (name, color, u, y, w, h, front, back, material = limestone) =>
    mass(name, color, facadeBox(frame, u, base + y, w, h, front, back), material);
  const meshes = [
    mass('cathedral-footprint', '#aaa99d', prism(rings[0], base, height * 0.71), limestone),
    box('cathedral-east-facade', cladding, 0, 0, 20.4, 30.8, 0.65, -3.6),
    mass('cathedral-east-gable', cladding, facadeSolid(frame,
      [[-10.2, base + 30.6], [10.2, base + 30.6], [0, base + 40]], 0.72, -4.3), limestone),
    mass('cathedral-gable-coping', dressedStone, facadeSolid(frame,
      [[-10.2, base + 30.5], [0, base + 40], [10.2, base + 30.5],
        [10.45, base + 31.2], [0, base + 40.8], [-10.45, base + 31.2]], 0.94, -4.6), limestone),
    mass('cathedral-nave-roof', '#535b62', facadeSolid(frame,
      [[-10.2, base + height * 0.71], [10.2, base + height * 0.71], [0, base + 34.5]], -4.4, -77), granite),
  ];
  for (const [i, u] of [-15.15, 15.15].entries()) {
    const tower = `cathedral-tower-${i + 1}`;
    meshes.push(box(`${tower}-shaft`, cladding, u, 0, 9.5, 29.8, 1.65, -8.7));
    const width = 8.6;
    const belfry = inset(rectangle(width, 13), u, base + 29.8, 1);
    const holes = [-1.75, 1.75].map(du => inset(arch(2.35, 6.1, 1.65, true), u + du, base + 32, 1));
    meshes.push(
      mass(`${tower}-belfry`, cladding, facadeSolid(frame, belfry, 1.36, -0.04, holes), limestone),
      box(`${tower}-back`, '#877f70', u, 29.8, width, 13, -6.8, -8.5),
      box(`${tower}-cap`, dressedStone, u, 42.8, 10.2, 0.9, 2.0, -9.0),
      box(`${tower}-cornice`, dressedStone, u, 29.45, 9.8, 0.62, 1.85, -8.9),
    );
    for (const [j, du] of [-3.75, 0, 3.75].entries()) {
      meshes.push(box(`${tower}-pier-${j}`, dressedStone, u + du, 30, 0.43, 12, 1.62, 1.32));
    }
    for (const [j, du] of [-1.75, 1.75].entries()) {
      for (let row = 0; row < 5; row++) {
        meshes.push(box(`${tower}-louvre-${j}-${row}`, '#5c534b', u + du, 32.3 + row * 0.82, 2.26, 0.19, 0.75, 0.2));
      }
    }
    for (const side of [-1, 1]) {
      meshes.push(box(`${tower}-buttress-${side}`, '#ccc3ad', u + side * 4.35, 0, 0.85, 28.7, 2.45, 1.6));
      meshes.push(box(`${tower}-pinnacle-${side}`, dressedStone, u + side * 4.24, 43.5, 0.73, 1.6, 1.52, 0.58));
      meshes.push(box(`${tower}-side-wall-${side}`, cladding, u + side * 4, 29.8, 0.58, 13, 1.32, -7));
    }
    meshes.push(...openings(frame, `${tower}-entrance`, '#564232',
      { u, y: base + entrance + 0.55, width: 2.8, spring: 3.1, height: 1.65, depth: 1.76, pointed: true }));
  }
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) * 2.15;
    meshes.push(...openings(frame, `cathedral-gable-lancet-${i + 1}`, '#383742',
      { u, y: base + 30.55, width: 0.81, spring: 2.9 - Math.abs(i - 2) * 0.55, height: 0.96,
        depth: 0.88, pointed: true }));
  }
  meshes.push(box('cathedral-portal-block', cladding, 0, 0, 12.1, entrance + 9.6, 1.58, 0.63));
  meshes.push(...openings(frame, 'cathedral-main-portal', '#352820',
    { u: 0, y: base + entrance + 1.6, width: 6.1, spring: 4.2, height: 2.65, depth: 1.76, pointed: true }));
  meshes.push(box('cathedral-portal-mullion', '#6c5d4b', 0, entrance + 1.65, 0.25, 4.8, 1.91, 1.68));
  for (let step = 0; step < 8; step++) {
    meshes.push(box(`cathedral-step-${step + 1}`, step % 2 ? '#b0aca4' : '#a4a09b', 0, 0,
      26.7 - step * 0.6, entrance + (step + 1) * 0.20, 8.2 - step * 0.75, 0.38, granite));
  }
  return { meshes, frame, window: { centerY: base + 22.9, radius: 5.35, depth: 0.81 } };
}

export function beauxArtsHotel({ rings, anchor, base, height }) {
  const frame = outlineFrame(rings, anchor, facadeEast.map(value => -value));
  const hotel = '#c7b79c';
  const roof = base + height;
  const box = (name, color, u, y, w, h, front, back, material = terracotta) =>
    mass(name, color, facadeBox(frame, u, y, w, h, front, back), material);
  const meshes = [
    mass('fairmont-main-footprint', hotel, prism(rings[0], base, height), limestone),
    box('fairmont-mason-facade', hotel, 0, base, 64, height, 0.22, -3.4),
  ];
  for (const [i, level] of [3.5, 8, height - 3.1, height - 1.65, height - 0.48].entries()) {
    meshes.push(box(`fairmont-belt-course-${i + 1}`, dressedStone, 0, base + level, 64.8, 0.45, 0.62, 0.20));
  }
  const glass = [], casings = [];
  for (let row = 0; row < 6; row++) {
    const y = base + 3 + row * ((height - 6) / 6);
    for (let col = 0; col < 16; col++) {
      const u = (col - 7.5) * 3.75;
      const opening = row === 0 ? arch(1.35, 2.2, 0.6) : rectangle(1.25, 2.15);
      casings.push(facadeSolid(frame, inset(opening, u, y - 0.1, 1.15), 0.46));
      glass.push(facadeSolid(frame, inset(opening, u, y, 1), 0.49));
    }
  }
  meshes.push(mass('fairmont-window-trim', '#655042', mergedGeometry(casings), bronze),
    mass('fairmont-window-glass', '#344354', mergedGeometry(glass), { roughness: 0.13, transmission: 0.65, ior: 1.52 }));
  for (const [i, u] of [-31.3, -28, -12, 12, 28, 31.3].entries()) {
    meshes.push(box(`fairmont-mason-pilaster-${i}`, dressedStone, u, base + 0.4, 0.65, height - 1.25, 0.73, 0.21));
  }
  meshes.push(box('fairmont-parapet-plinth', '#8b8176', 0, roof, 65, 0.31, 0.68, -0.52));
  const cresting = Array.from({ length: 30 }, (_, i) => {
    const u = (i - 14.5) * 2.12;
    const crest = [[-1.06, 0], [1.06, 0], [1.06, 0.25], [0.67, 0.25], [0.40, 0.53],
      [0.22, 0.58], [0, 0.92], [-0.22, 0.58], [-0.40, 0.53], [-0.67, 0.25], [-1.06, 0.25]];
    return facadeSolid(frame, inset(crest, u, roof + 0.27, 1), 0.53, -0.13);
  });
  meshes.push(mass('fairmont-scalloped-cresting', dressedStone, mergedGeometry(cresting), terracotta));
  meshes.push(box('fairmont-roof-deck', '#5e5a54', 0, roof - 0.15, 64.8, 0.20, 0.10, -11.3, concrete));
  return meshes;
}

export function terracedPark({ rings, ground }) {
  const [ring] = rings;
  if (ring.length < 4) throw new Error('Huntington Park needs four corners');
  const center = [0, 1].map(axis => ring.reduce((sum, point) => sum + point[axis], 0) / ring.length);
  const at = (x, z) => ground.sampleHeight(x, z) ?? 0;
  const garden = facadeFrame(center, facadeEast);
  const patches = [];
  const grade = (u, d) => {
    const [x, , z] = garden(u, 0, d);
    return [x, at(x, z), z];
  };
  function patch(name, color, minU, maxU, minD, maxD, offset, material = concrete) {
    const positions = [[minU, minD], [maxU, minD], [minU, maxD], [maxU, maxD]]
      .flatMap(([u, d]) => garden(u, 0, d));
    const geometry = ground.drapeSurface({ primitive: 'mesh', positions, indices: [0, 2, 1, 1, 2, 3] }, offset);
    if (geometry) patches.push(mass(name, color, geometry, material));
  }
  patch('huntington-cross-path', '#bda486', -36, 36, -2.4, 2.4, 0.31);
  patch('huntington-mall', '#c5ad91', -3.4, 3.4, -23, 22, 0.33);
  patch('huntington-west-plaza', '#aaa69d', -10, 10, -23, -12, 0.36);
  for (const [i, [u0, u1, d0, d1]] of [[-36, -5, -22, -3.4], [-36, -5, 3.4, 22],
    [5, 36, -22, -3.4], [5, 36, 3.4, 22]].entries()) {
    patch(`huntington-terrace-lawn-${i + 1}`, i % 2 ? '#426a34' : '#527a3a', u0, u1, d0, d1,
      0.38 + (i % 2) * 0.14, foliage);
    patch(`huntington-terrace-walk-${i + 1}`, '#8f8773', u0, u1, d0 - 0.65, d0, 0.43);
  }
  const [x, y, z] = grade(1.8, -6.5);
  const cylinder = (name, color, x, z, radius, y, h, material) =>
    mass(name, color, prism(translateRing(circle(radius), x, z), y, h), material);
  patches.push(
    cylinder('tortoise-fountain-plinth', '#b8aa93', x, z, 4.45, y, 0.64, limestone),
    cylinder('tortoise-fountain-coping', '#cec0a5', x, z, 4.19, y + 0.63, 0.16, limestone),
    mass('tortoise-fountain-pool', '#81c3bd', discAt(x, z, 3.72, y + 0.805),
      { roughness: 0.075, transmission: 0.95, ior: 1.333 }),
    cylinder('tortoise-fountain-column', '#557e72', x, z, 0.57, y + 0.7, 1.92, bronze),
    mass('tortoise-fountain-upper-bowl', '#668b79', ellipsoid([x, y + 2.44, z], [1.53, 0.31, 1.53]), bronze),
    cylinder('tortoise-fountain-finial', '#658d80', x, z, 0.20, y + 2.46, 0.56, bronze),
  );
  for (const [i, [dx, dz]] of circle(1.37, 4).entries()) {
    patches.push(mass(`tortoise-sculpture-${i + 1}`, '#416b5c',
      ellipsoid([x + dx, y + 2.50, z + dz], [0.28, 0.15, 0.29]), bronze));
  }
  const positions = [[-33, -17], [-24, -18], [-23, 19], [-34, 16], [-13, 20], [30, -15], [22, -19], [19, 18],
    [29, 15], [35, 20], [34, -18], [-34, -8], [26, -5], [-28, 21], [-3.8, -20]];
  for (const [i, [u, d]] of positions.entries()) {
    const [tx, ty, tz] = grade(u, d);
    const size = 3.25 + (i * 11 % 10) / 6;
    patches.push(cylinder(`huntington-tree-${i + 1}-trunk`, '#584536', tx, tz, 0.29, ty, size * 1.31, { roughness: 0.94 }));
    for (let j = 0; j < 3; j++) {
      const skew = j - 1;
      patches.push(mass(`huntington-tree-${i + 1}-crown-${j + 1}`, ['#2e5436', '#365f3d', '#416c42'][j],
        ellipsoid([tx + skew * size * 0.42, ty + size * (1.52 - 0.12 * Math.abs(skew)), tz + skew * 0.67],
          [size * 0.72, size * 0.72, size * 0.75]), foliage));
    }
  }
  return patches;
}
