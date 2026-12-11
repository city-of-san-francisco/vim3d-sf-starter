import assert from 'node:assert/strict';
import test from 'node:test';
import { populateCharacters } from '../src/characters/index.mjs';
import { sceneFilename } from '../src/files.mjs';
import { surfaceMesh } from '../src/meshes.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';

const square = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const ground = (x, z) => 12 + x * 0.08 - z * 0.04;
const lawn = surfaceMesh([square(-22, -22, 22, 22)], 0);
lawn.positions = lawn.positions.map((n, i, coordinates) =>
  i % 3 === 1 ? ground(coordinates[i - 1], coordinates[i + 1]) : n);
const layers = [{ meshes: [
  { name: 'park--grass-0', geometry: lawn },
  { name: 'building--walls', geometry: { primitive: 'extrude', footprint: square(-10, -10, 10, 10), base: 0, height: 30 } },
] }];

test('procedural crowds are seeded, capped, separated, and grounded on the rendered slope', () => {
  const place = seed => populateCharacters(layers, { seed, maxCharacters: 8 });
  const { spawns, meshes } = place('alamo');
  assert.equal(spawns.length, 8);
  assert.deepEqual(spawns, place('alamo').spawns);
  assert.notDeepEqual(spawns, place('other').spawns);
  for (const [i, { id, point: [x, z] }] of spawns.entries()) {
    assert.ok(Math.abs(x) > 10 || Math.abs(z) > 10, `${id} intersects the building`);
    assert.ok(spawns.slice(i + 1).every(({ point }) => Math.hypot(x - point[0], z - point[1]) >= 1.7));
    let clearance = Infinity;
    for (const { geometry: { positions } } of meshes.filter(mesh => mesh.name.startsWith(`${id}--`))) {
      for (let i = 0; i < positions.length; i += 3) {
        clearance = Math.min(clearance, positions[i + 1] - ground(positions[i], positions[i + 2]));
      }
    }
    assert.ok(clearance >= -1e-6 && clearance <= 0.04, `${id}: surface clearance is ${clearance}`);
  }
});

test('a district population profile concentrates a capped mix of characters on its local surfaces', () => {
  const surfaces = [
    { name: 'park--grass-0', geometry: surfaceMesh([square(-70, -30, -10, 30)], 0) },
    { name: 'park--path', geometry: surfaceMesh([square(-10, -30, 10, 30)], 0) },
    { name: 'embarcadero-plaza-concrete-apron', geometry: surfaceMesh([square(10, -30, 70, 30)], 0) },
  ];
  const { meshes, spawns } = populateCharacters([{ meshes: surfaces }], {
    seed: 'city-plaza', bounds: [-25, -20, 25, 20], maxCharacters: 15,
    areaPerCharacter: { lawn: 40, path: 40, plaza: 40 }, picnicChance: 0, dogChance: 0,
  });
  assert.equal(spawns.length, 15);
  assert.ok(spawns.every(({ point: [x, z] }) => Math.abs(x) <= 25 && Math.abs(z) <= 20));
  assert.deepEqual(new Set(spawns.filter(({ kind }) => kind === 'lawn').map(({ pose }) => pose)), new Set(['picnic-seat']));
  assert.ok(spawns.some(({ kind, pose }) => kind === 'path' && pose === 'walk'));
  assert.ok(spawns.some(({ kind, pose }) => kind === 'plaza' && pose === 'look-up'));
  const routes = new Set(meshes.map(mesh => mesh.animation).filter(Boolean));
  assert.ok(routes.size > 0);
  for (const { id, path } of routes) {
    assert.equal(spawns.find(spawn => spawn.id === id).kind, 'path');
    for (const { axis, stops } of path) {
      if (axis === 'tx') assert.ok(stops.every(({ value }) => Math.abs(value) <= 10));
      if (axis === 'tz') assert.ok(stops.every(({ value }) => Math.abs(value) <= 20));
    }
  }
});

test('picnic props and both seats are placed together within the population bounds', () => {
  const bounds = [-4, -4, 4, 4];
  const lawn = { name: 'park--grass-0', geometry: surfaceMesh([square(-10, -10, 10, 10)], 0) };
  const { meshes, spawns } = populateCharacters([{ meshes: [lawn] }], {
    seed: 16, bounds, maxCharacters: 6, areaPerCharacter: { lawn: 4 }, picnicChance: 1, dogChance: 0,
  });
  const mats = meshes.filter(({ name }) => /^mat-\d+--check-0$/.test(name));
  assert.ok(mats.length > 0);
  for (const { name } of mats) {
    const id = Number(name.match(/^mat-(\d+)/)[1]);
    assert.ok(id >= 2, 'picnic props were emitted for a single seat');
    const [left, right] = spawns.slice(id - 2, id);
    assert.equal(left.pose, 'picnic-seat');
    assert.equal(right.pose, 'picnic-seat');
    assert.equal(left.point[1], right.point[1]);
    assert.ok(Math.abs(right.point[0] - left.point[0] - 1.8) < 1e-9);
    assert.ok(meshes.some(mesh => mesh.name === `cups-${id}--paper`));
    for (const { boundsMeters: { min, max } } of meshes.filter(({ name }) =>
      name.startsWith(`mat-${id}--`) || name.startsWith(`cups-${id}--`))) {
      assert.ok(min[0] >= bounds[0] && min[2] >= bounds[1] && max[0] <= bounds[2] && max[2] <= bounds[3]);
    }
  }
});

test('the PS2 build switch adds a crowd to existing plaza scenes without changing the default', async () => {
  const name = 'embarcadero';
  const entry = (await sceneEntries()).get(name);
  const original = checkScene(name, await buildScene(name, entry, { offline: true }));
  const styled = checkScene(name, await buildScene(name, entry, { offline: true, style: 'ps2' }));
  assert.ok(!original.objects.some(({ path }) => path.startsWith('/obj/ped-')));
  assert.ok(styled.objects.some(({ path }) => /^\/obj\/ped-\d+--/.test(path)));
  assert.ok(styled.world.haze.density > 0);
});

test('the PS2 build switch omits street-level haze from the overhead neighborhoods map', async () => {
  const name = 'sf-neighborhoods';
  const entry = (await sceneEntries()).get(name);
  const text = await buildScene(name, entry, { offline: true, style: 'ps2' });
  assert.match(text, /view camera Neighborhoods/);
  assert.equal(checkScene(name, text).world.haze?.density ?? 0, 0);
});

test('PS2 build outputs cannot overwrite a named scene recipe', async () => {
  const entries = await sceneEntries();
  const paths = [...entries.keys()].flatMap(name => [sceneFilename(name), sceneFilename(name, 'ps2')]);
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(paths.includes('alamo-square.ps2.vim3d'));
  assert.ok(paths.includes('alamo-square-ps2.vim3d'));
});
