import assert from 'node:assert/strict';
import test from 'node:test';
import { articulateBuildings } from '../src/arch/architectural-city.mjs';
import { geometryObject } from '../src/arch/building-base.mjs';
import { roadMarkings } from '../src/arch/road-markings.mjs';
import { terrainApron } from '../src/arch/terrain-apron.mjs';
import { selectWindowStyle, windowGeometry, windowStyles } from '../src/arch/window-styles.mjs';
import { wallFrame } from '../src/facade.mjs';
import { file, readJson } from '../src/files.mjs';
import { districtGraph, executeDistrict } from '../src/map-graph.mjs';

test('collinear footprint subdivisions do not change the window recesses or finishes', () => {
  const generate = (footprint, windowStyle) => articulateBuildings({ buildings: { meshes: [{ ...geometryObject('lot', {
    primitive: 'extrude', footprint, base: 0, height: 8,
  }, '#ffffff'), lot: { position: [3, 2.5], attributes: { windowStyle } } }] } }).meshes;
  const corners = [[0, 0], [6, 0], [6, 5], [0, 5]];
  const subdivided = [...corners, [0, 4], [0, 3], [0, 2], [0, 1]];
  const frames = new Set();
  for (const name of Object.keys(windowStyles)) {
    const expected = generate(corners, name);
    assert.ok(expected.find(({ name }) => name === 'city-glazing').geometry.indices.length);
    assert.deepEqual(generate(subdivided, name), expected);
    frames.add(JSON.stringify(expected.find(({ name }) => name === 'city-window-metal').geometry));
  }
  assert.equal(frames.size, 5);
});

test('projecting bay window caps face outward on either side of a wall', () => {
  const bottom = 10, top = 11.5;
  for (const outward of [1, -1]) {
    const wall = wallFrame([0, 0], [4, 0], outward);
    const { frame: { positions, indices } } = windowGeometry(wall, [{ u: [1, 2.69], v: [bottom, top] }], windowStyles.bay);
    const normals = new Map([[bottom, []], [top, []]]);
    for (let i = 0; i < indices.length; i += 3) {
      const [[x, y, z], [ax, ay, az], [bx, by, bz]] = indices.slice(i, i + 3)
        .map(index => positions.slice(3 * index, 3 * index + 3));
      if (y !== ay || y !== by) continue;
      const normalY = (az - z) * (bx - x) - (ax - x) * (bz - z);
      if (normalY) normals.get(y).push(Math.sign(normalY));
    }
    assert.deepEqual(normals.get(top), [1, 1, 1, 1]);
    assert.deepEqual(normals.get(bottom), [-1, -1, -1, -1]);
  }
});

test('window selection prefers an explicit style, then a zone, then the seeded position', () => {
  const position = [14.423, -5.791], seed = 20;
  assert.equal(selectWindowStyle(position, seed, { windowStyle: 'bay', zone: 'historic' }), 'bay');
  assert.equal(selectWindowStyle(position, seed, { windowStyle: 'unknown', zone: 'historic' }), 'arched');
  assert.equal(selectWindowStyle(position, seed, { zone: 'waterfront' }, { waterfront: 'ribbon' }), 'ribbon');
  const fallback = selectWindowStyle(position, seed);
  assert.equal(selectWindowStyle([...position], seed, { zone: 'unknown' }), fallback);
  assert.ok(Array.from({ length: 8 }, (_, i) => selectWindowStyle([position[0] + i, position[1]], seed))
    .some(style => style !== fallback));
});

test('lot attributes reach the architecture layer through forEach and placement without altering massing', async () => {
  const config = await readJson(file('districts/city-builder.json'));
  const run = async () => {
    const graph = await districtGraph('city-builder', config);
    const targets = ['district', 'scene-architectural'];
    return new Map(await Promise.all(targets.map(async target =>
      [target, (await executeDistrict(graph, {}, { target, offline: true })).scenes.get(target)])));
  };
  const baseline = await run();
  const massing = scene => scene.get('district').find(({ id }) => id === 'buildings').meshes;
  const before = massing(baseline);
  const target = before[0];
  assert.match(target.lot.id, /^(left|right)-\d+$/);
  const original = baseline.get('scene-architectural').find(({ id }) => id === 'architecture')
    .meshes.find(({ name }) => name === `${target.name}--mass-1`).feature.windowStyle;
  const windowStyle = Object.keys(windowStyles).find(style => style !== original);
  config.layerOptions.lots.attributesByLot = { [target.lot.id]: { windowStyle } };
  const after = await run();
  assert.deepEqual(massing(after).map(({ lot, ...mesh }) => mesh), before.map(({ lot, ...mesh }) => mesh));
  const mass = after.get('scene-architectural').find(({ id }) => id === 'architecture')
    .meshes.find(({ name }) => name === `${target.name}--mass-1`);
  assert.equal(mass.feature.windowStyle, windowStyle);
  assert.equal(mass.geometry.width, windowStyles[windowStyle].width);
});

test('terrain apron follows each boundary sample before leveling outside the terrain', () => {
  const grid = { columns: 3, rows: 2, origin: [-2, -3], spacing: [2, 3], heights: [2, 4, 6, -1, 1, 3] };
  const { geometry, boundsMeters } = terrainApron(grid, { transitionM: 5, extentM: 30 });
  assert.deepEqual(geometry.positions.slice(0, 18), [-2, 2, -3, 0, 4, -3, 2, 6, -3, 2, 3, 0, 0, 1, 0, -2, -1, 0]);
  assert.deepEqual(geometry.indices.slice(0, 6), [0, 1, 6, 1, 7, 6]);
  assert.deepEqual(boundsMeters, { min: [-32, -1, -33], max: [32, 6, 30] });
  assert.ok(geometry.positions.slice(18).filter((_, i) => i % 3 === 1).every(y => y === -1));
});

test('double yellow paint is two separate 12 cm ribbons on the road grade', () => {
  const curve = { kind: 'curve', vertices: [[1, 0, 0], [7, 0, 0]] };
  const terrain = { columns: 2, rows: 2, origin: [0, -2], spacing: [8, 4], heights: [0, 4, 4, 8] };
  const markings = roadMarkings(curve, terrain, { style: 'double-solid', surfaceOffsetM: 0.08 });
  assert.equal(markings.length, 2);
  const [left, right] = markings.map(({ boundsMeters: { min, max }, geometry, color, roughness, emission }) => {
    assert.ok(Math.abs(max[2] - min[2] - 0.12) < 1e-9);
    assert.equal(color, '#e4ab28');
    assert.equal(roughness, 0.74);
    assert.equal(emission, undefined);
    for (let i = 0; i < geometry.positions.length; i += 3) {
      const [x, y, z] = geometry.positions.slice(i, i + 3);
      assert.ok(Math.abs(y - (x / 2 + z + 2 + 0.084)) < 1e-9);
    }
    return [min[2], max[2]];
  });
  assert.ok(Math.abs(left[0] - right[1] - 0.12) < 1e-9);
  assert.ok(Math.abs(left[0] + right[1]) < 1e-9);
});
