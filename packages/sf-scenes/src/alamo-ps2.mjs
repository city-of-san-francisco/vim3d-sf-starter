import { geometryObject } from './arch/building-base.mjs';
import { buildCharacter } from './characters/character.mjs';
import { facetedDome, facetedPrism, transformMesh } from './characters/mesh.mjs';
import { buildCorgi, picnicBlanket, picnicCups } from './characters/picnic.mjs';
import { localProjection } from './geometry.mjs';
import { openRing } from './meshes.mjs';
import { paletteMeshes, sunsetSky } from './ps2-style.mjs';

const yaw = -81;
const angle = yaw * Math.PI / 180;
const c = Math.cos(angle), s = Math.sin(angle);
const alamoPoint = (u, y, v) => [c * u + s * v, y, -s * u + c * v];
const lawnHeight = (u, v) => 1.8 - 0.105 * u + 0.126 * (v - 18);
const streetHeight = u => 1.8 - 0.105 * u;
const pathV = u => 27 + 0.003 * (u + 2) ** 2;
const row = [
  ['0110065', -21, 13.3, '#698ca9'], ['0109792', -14, 13, '#8b9e6c'],
  ['0112685', -7.1, 12, '#d1a65f'], ['0112735', -0.3, 12, '#b77163'],
  ['0093068', 6.5, 11.7, '#9692af'], ['0105612', 13.3, 11.6, '#c9b080'],
];
const stone = '#aa927e', ivory = '#ead3aa', glass = '#343943';

function streetFaceDepth(footprint, u, v, halfWidth) {
  const ring = footprint.map(([x, z]) => [c * x - s * z - u, s * x + c * z - v]);
  let front = -Infinity;
  for (const [i, [x, z]] of ring.entries()) {
    if (Math.abs(x) <= halfWidth) front = Math.max(front, z);
    const [nextX, nextZ] = ring[(i + 1) % ring.length];
    for (const edge of [-halfWidth, halfWidth]) {
      if ((x < edge && edge < nextX) || (nextX < edge && edge < x)) {
        front = Math.max(front, z + (nextZ - z) * (edge - x) / (nextX - x));
      }
    }
  }
  return front;
}

function lady([id, u, v, color], i, footprints) {
  const w = 6.15, h = 8.35 + [0.3, 0, 0.28, -0.2, 0.08, -0.27][i];
  const hw = w / 2, rise = [2.65, 3.1, 2.45, 2.72, 2.45, 2.72][i];
  const y = streetHeight(u);
  const plan = (x, z) => {
    const [a, , b] = alamoPoint(u + x, 0, v + z);
    return [a, b];
  };
  const footprint = footprints.get(`201006.${id}`) ??
    [[-w/2, 0], [-w/2, -17], [w/2, -17], [w/2, 0]].map(([x, z]) => plan(x, z));
  const sidingFront = 0.44;
  const shift = Math.max(0, streetFaceDepth(footprint, u, v, hw) + 0.01 - sidingFront);
  const name = `lady-${i + 1}`;
  const { box, add, finish } = paletteMeshes(name, alamoPoint, yaw);
  const part = (group, tone, x, level, z, width, height, depth, options) =>
    box(group, tone, [u + x, y + level, v + z + shift], [width, height, depth], options);
  const trim = (x, level, z, width, height, depth, options) =>
    part('trim', ivory, x, level, z, width, height, depth, options);
  const panel = (group, tone, points, indices) => add(group, tone, { primitive: 'mesh',
    positions: points.flatMap(([x, level, z]) => [u + x, y + level, v + z + shift]), indices });

  panel('paint', color, [[-hw, h, 0.42], [hw, h, 0.42], [0, h + rise, 0.42]], [0, 1, 2]);
  for (const side of [-1, 1]) {
    const eave = side * (hw + 0.22), peak = h + rise + 0.18;
    panel('roof', '#42404b', [[eave, h, 0.67], [0, peak, 0.67], [0, peak, -16.8 - shift],
      [eave, h, -16.8 - shift]], side === -1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    trim(eave / 2, (h + peak) / 2, 0.69, Math.hypot(eave, peak - h), 0.18, 0.25,
      { rotate: [0, 0, -side * Math.atan2(peak - h, Math.abs(eave)) * 180 / Math.PI] });
  }
  part('paint', color, 0, h / 2, sidingFront - (0.42 + shift) / 2, w, h, 0.42 + shift);
  for (const height of [0.24, 1.27, 4.38, 7.88, h]) trim(0, height, 0.53, w + 0.21, 0.14, 0.32);
  for (let k = 0; k < 26; k++) {
    const level = 0.38 + 0.292 * k;
    part('courses', '#9a9271', 0, level, 0.453, w - 0.1, 0.025, 0.024);
  }
  for (const x of [-hw + 0.06, hw - 0.06]) trim(x, 4.7, 0.57, 0.13, 6.42, 0.24);
  part('paint', color, -0.78, 4.62, 0.84, 3.54, 6.12, 1.15, { chamfer: 0.28 });
  for (const level of [1.54, 4.42, 7.7]) trim(-0.78, level, 0.91, 3.72, 0.17, 1.23, { chamfer: 0.28 });
  for (const level of [2.98, 6.12]) {
    for (const x of [-1.88, -0.78, 0.32]) {
      trim(x, level, 1.445, 0.91, 2.17, 0.14);
      part('glass', glass, x, level, 1.531, 0.68, 1.86, 0.04);
      part('reflect', '#696976', x, level + 0.5, 1.556, 0.68, 0.46, 0.021);
      trim(x, level - 0.1, 1.564, 0.72, 0.069, 0.055);
    }
  }
  for (const [x, level, z, width, height] of [[0, h + 0.95, 0.48, 1.55, 1.31], [1.82, 6.07, 0.52, 0.93, 1.99]]) {
    trim(x, level, z, width, height, 0.23);
    part('glass', glass, x, level, z + 0.126, width - 0.24, height - 0.23, 0.06);
    trim(x, level, z + 0.163, 0.08, height - 0.20, 0.08);
  }
  part('door', '#493c3d', 1.86, 2.9, 0.49, 1.23, 2.85, 0.14);
  part('glass', glass, 1.86, 3.21, 0.574, 0.67, 1.09, 0.06);
  trim(1.86, 4.38, 0.88, 1.92, 0.18, 1.01);
  for (const x of [0.99, 2.74]) trim(x, 2.87, 1.11, 0.14, 2.98, 0.16);
  for (let step = 0; step < 8; step++) {
    const height = (step + 1) * 0.177;
    part('stairs', stone, 1.87, height / 2, 3.7 - step * 0.38, 1.74, height, 0.44);
  }
  part('stairs', stone, 1.87, 0.71, 0.84, 1.79, 1.42, 0.76);
  for (let j = 0; j < 3; j++) add('hedge', ['#465938', '#576841', '#4b5e3a'][i % 3],
    transformMesh(facetedDome(0.81, 0.86, 0.65, { sides: 7, bands: 3, endPitch: 2.35 }),
      { translate: [u - 2.17 + j * 0.83, y + 0.5, v + 2.54 + (j % 2) * 0.26 + shift] }));
  return [geometryObject(`${name}--walls`, { primitive: 'extrude', footprint, base: y - 0.22, height: h + 0.22 }, color),
    ...finish()];
}

function park() {
  const { add, box, finish } = paletteMeshes('park', alamoPoint, yaw);
  const ground = ['#637345', '#6b7746', '#707a47', '#697746', '#717a45'];
  function strip(name, color, u0, u1, lower, upper, height, offset = 0) {
    const vertex = (u, v) => [u, height(u, v) + offset, v];
    add(name, color, { primitive: 'mesh', positions: [
      vertex(u0, lower(u0)), vertex(u0, upper(u0)), vertex(u1, upper(u1)), vertex(u1, lower(u1)),
    ].flat(), indices: [0, 1, 2, 0, 2, 3] });
  }
  for (let i = 0; i < 34; i++) {
    const a = i * 4 - 68, b = a + 4;
    for (let j = 0; j < 19; j++) {
      const band = (i * 11 + j * 7 + (i * j) % 11) % ground.length;
      strip(`grass-${band}`, ground[band], a, b, () => 18 + j * 4, () => 22 + j * 4, lawnHeight);
    }
    strip('path', '#b69b79', a, b, u => pathV(u) - 1.3, u => pathV(u) + 1.3, lawnHeight, 0.04);
    strip('road', '#514850', a, b, () => 10, () => 17.4, streetHeight, -0.1);
    strip('walk', '#ad9985', a, b, () => 17.4, () => 18, streetHeight);
    strip('block', '#827064', a, b, () => -62, () => 10, streetHeight, -0.12);
  }
  for (let i = 0; i < 610; i++) {
    const u = ((i * 131) % 613) / 613 * 79 - 42;
    const v = ((i * 317) % 617) / 617 * 32 + 20;
    if (Math.abs(v - pathV(u)) < 1.8) continue;
    const w = 0.11 + ((i * 37) % 9) * 0.105;
    strip(`grass-fleck-${i % 3}`, ['#78814e', '#596a45', '#6c7543'][i % 3],
      u, u + w, x => v + (x - u) * 0.19, x => v + (x - u) * 0.19 + 0.062, lawnHeight, 0.012);
  }
  for (const [i, [u, v, size]] of [[-14.1, 39, 1.04], [13.5, 40.3, 0.89], [22.5, 26.4, 0.93],
    [-28.7, 25.5, 0.95], [29.5, 31.1, 1.2]].entries()) {
    const y = lawnHeight(u, v);
    add('trunk', '#564335', transformMesh(facetedPrism(0.28 * size, 0.26 * size, 0.16 * size, 0.14 * size,
      4.85 * size, { sides: 6 }), { translate: [u, y - 0.08, v], rotate: [0, 0, 4 - i] }));
    box('trunk', '#564335', [u + 0.5 * size, y + 3.6 * size, v], [0.18, 2.5 * size, 0.19], { rotate: [0, 0, -37] });
    for (const [j, [x, z, level, r]] of [[-1.7, 0.1, 5.15, 2.35], [0.23, -0.75, 6.3, 2.65],
      [1.55, 0.75, 5.5, 2.22], [-0.1, 1.2, 5.0, 2.34], [0.83, -1.8, 5.05, 1.94]].entries()) {
      add(`leaves-${j % 3}`, ['#3f5939', '#4c623c', '#576945'][j % 3],
        transformMesh(facetedDome(r * size, r * size * 0.78, r * size, { sides: 7, bands: 4, endPitch: Math.PI }),
          { translate: [u + x * size, y + level * size, v + z * size], rotate: [0, i * 29 + j * 17, 0] }));
    }
  }
  return finish();
}

function skyline() {
  const { add, box, finish } = paletteMeshes('city', alamoPoint, yaw);
  const belts = [
    { name: 'mid', depth: -76, spacing: 6, count: 25, base: -4,
      colors: ['#786371', '#8e7480', '#977c85'], trim: '#ad8e93' },
    { name: 'far', depth: -112, spacing: 7, count: 26, base: -6,
      colors: ['#967682', '#a5848b', '#b08a8b'], trim: '#bd9696' },
  ];
  for (const [tier, { name, depth, spacing, count, base, colors, trim }] of belts.entries()) {
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * spacing + ((i * 29) % 11) * 0.47;
      const z = depth - ((i * 11) % 7) * 1.7;
      const w = 4.6 + ((i * 13) % 7) * 0.52;
      const d = 4.8 + ((i * 17) % 5) * 0.6;
      const h = 25 + ((i * 17 + tier * 7) % 19) * 0.87 + tier * 4;
      const tone = (i + Math.floor(i / 3)) % colors.length;
      box(`${name}-${tone}`, colors[tone], [x, base + h / 2, z], [w, h, d]);
      if (i % 4 !== 1) {
        const cap = 0.7 + (i % 5) * 0.55;
        box(`${name}-${tone}`, colors[tone], [x, base + h + cap / 2, z], [w * 0.66, cap, d * 0.72]);
      }
      if (tier === 0 && i % 3 !== 0) {
        for (let y = base + h - 1.8; y > 17; y -= 1.32) {
          for (const offset of [-0.29, 0, 0.29]) {
            box('mid-windows', trim, [x + w * offset, y, z + d / 2 + 0.02], [w * 0.16, 0.31, 0.04]);
          }
        }
      }
    }
  }
  for (let i = 0; i < 35; i++) {
    const x = i * 3.9 - 58 + ((i * 37) % 13) * 0.18, z = -44 - (i % 3) * 12;
    const h = 7 + ((i * 37) % 19), w = 3 + ((i * 13) % 5);
    const shade = i % 4;
    box(`tower-${shade}`, ['#766575', '#917380', '#a78185', '#88717c'][shade], [x, h / 2 - 2.4, z], [w, h, 4.1]);
    if (i % 3 === 0) {
      box('cap', '#9b7980', [x, h - 1.95, z], [w * 0.68, 1, 3.3]);
      for (let y = 2; y < h - 3; y += 1.24) box('lights', '#ae9195', [x, y, z + 2.07], [w * 0.67, 0.19, 0.02]);
    }
  }
  const x = 16.2, z = -49, h = 37;
  add('pyramid', '#e6c1a6', transformMesh(facetedPrism(4.25, 4.25, 0.08, 0.08, h, { sides: 4, phaseDeg: 45 }),
    { translate: [x, -3, z] }));
  for (let y = 3; y < h - 10; y += 1.52) {
    const w = 5.85 * (1 - (y + 3) / h);
    box('pyramid-bands', '#9e8184', [x, y, z + w / 2 + 0.06], [w * 0.94, 0.25, 0.15]);
  }
  return finish();
}

function picnic() {
  const x = -0.85, z = 40.9;
  const props = { point: alamoPoint, yawDeg: yaw, height: lawnHeight };
  const person = (u, v, direction, options, above = 0.035) => {
    const [x, baseY, z] = alamoPoint(u, lawnHeight(u, v) + above, v);
    return buildCharacter({ hat: 'none', backpack: 'none', accessory: 'none', stubble: false, sunglasses: false,
      ...options, position: [x, z], baseY, yawDeg: yaw + direction }).meshes;
  };
  return [
    ...picnicBlanket({ ...props, x, z }),
    ...picnicCups({ ...props, positions: [[x - 0.9, z + 0.78], [x + 0.25, z + 0.77]] }),
    ...person(x - 1.02, z - 0.62, 16, { id: 'nina', archetype: 'mission-skater', hair: 'long',
      pose: 'picnic-seat', colors: { skin: '#ba7d58', outerwear: '#b88136', shirt: '#eadac3', hair: '#3c2528', pants: '#35354c' } }),
    ...person(x - 0.08, z - 0.8, -15, { id: 'lea', archetype: 'embarcadero-commuter', hair: 'bob',
      pose: 'picnic-seat', heightM: 1.68, outerwear: 'jacket', poseOverrides: {
        elbowL: [-85, -22, -22], head: [-6, -15, 6],
      }, colors: { skin: '#deab85', outerwear: '#4e7199', shirt: '#eadabc', hair: '#bd8146', pants: '#383649' } }),
    ...person(-9.5, pathV(-9.5), 82, { id: 'jogger', archetype: 'dolores-wanderer', pose: 'jog-stride', outerwear: 'tee',
      colors: { shirt: '#b35c53', pants: '#3f4053', shoes: '#e7caac' } }, 0.026),
    ...buildCorgi({ position: alamoPoint(x + 1.02, lawnHeight(x + 1.02, z + 0.13) + 0.033, z + 0.13), yawDeg: yaw - 57 }),
  ];
}

export const alamoLayers = {
  'gen:alamo-park': { inputs: [], render: () => ({
    meshes: [...park(), ...skyline(), sunsetSky(alamoPoint, yaw, { depth: 145 })], sources: [],
  }) },
  'gen:alamo-picnic': { inputs: [], render: () => ({ meshes: picnic(), sources: [] }) },
  'gen:painted-ladies': {
    inputs: [{ name: 'dataset', type: 'geojson' }],
    render({ dataset }, { origin }) {
      const projection = localProjection(origin);
      const ids = new Set(row.map(([id]) => `201006.${id}`));
      const footprints = new Map(dataset.features.flatMap(({ geometry, properties }) => {
        const id = String(properties.sf16_bldgid);
        if (!ids.has(id) || !['Polygon', 'MultiPolygon'].includes(geometry?.type)) return [];
        const ring = geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates[0][0];
        return [[id, openRing(ring.map(pos => {
          const [east, north] = projection.eastNorth(pos);
          return [east, -north];
        }))]];
      }));
      return { meshes: row.flatMap((house, i) => lady(house, i, footprints)),
        sources: footprints.size ? [dataset.id] : [] };
    },
  },
};
