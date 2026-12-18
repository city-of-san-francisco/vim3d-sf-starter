import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { CharacterAsset } from '../src/characters/character-asset.mjs';
import { characterLayers } from '../src/characters/nodes.mjs';
import { CarAsset, CAR_TYPES } from '../src/vehicles/car-asset.mjs';
import { buildVehicle } from '../src/vehicles/vehicle.mjs';
import { serializeObjects } from '../src/c3d.mjs';
import materials from '../materials/catalog.json' with { type: 'json' };

test('character seeds reproduce geometry and vary body type and palette independently', () => {
  const build = seed => new CharacterAsset({ seed }).modelAt();
  const first = build('market');
  assert.deepEqual(first, build('market'));
  const other = build('mission');
  for (const key of ['skin', 'hair', 'outerwear']) assert.notEqual(first.spec.palette[key], other.spec.palette[key], key);
  assert.notDeepEqual(first.spec.build, other.spec.build);
  assert.equal(new CharacterAsset({ seed: 'market', heightM: 1.5 }).modelAt().spec.build.heightM, 1.5);
});

test('behaviors sample idle, sitting, a returning sidewalk walk and deterministic bounded wander', () => {
  assert.equal(new CharacterAsset({ behavior: 'idle' }).sample().pose, 'idle');
  assert.equal(new CharacterAsset({ behavior: 'sit' }).sample().pose, 'sit');
  const walk = new CharacterAsset({ behavior: { type: 'walk-path', speed: 2, path: [[0, 0], [0, 5], [5, 5]] } });
  assert.deepEqual(walk.sample(3).position, [1, 5]);
  assert.equal(walk.sample(3).yawDeg, 90);
  assert.deepEqual(walk.sample(7).position, [1, 5]);
  assert.equal(walk.sample(7).yawDeg, 270);
  assert.deepEqual(walk.sample(2.5).position, [0, 5]);
  assert.equal(walk.sample(2.5).yawDeg, 90);
  assert.deepEqual(walk.sample(7.5).position, [0, 5]);
  assert.equal(walk.sample(7.5).yawDeg, 180);
  assert.notDeepEqual(walk.sample(0).poseOverrides, walk.sample(0.25).poseOverrides);
  const wander = seed => new CharacterAsset({ seed, position: [10, 5], behavior: { type: 'wander', radius: 2 } });
  const samples = asset => Array.from({ length: 10 }, (_, seconds) => asset.sample(seconds).position);
  assert.deepEqual(samples(wander(1)), samples(wander(1)));
  assert.notDeepEqual(samples(wander(1)), samples(wander(2)));
  assert.ok(samples(wander(1)).every(([x, z]) => Math.hypot(x - 10, z - 5) <= 2));
  assert.throws(() => new CharacterAsset({ behavior: { type: 'walk-path', path: [[0, 0], [0, 0]] } }), /nonzero length/);
});

test('scene nodes sample seeded assets at the requested time and custom behaviors are injectable', () => {
  const custom = new CharacterAsset({
    behavior: 'look', behaviors: { look: () => seconds => ({ pose: 'look-up', yawDeg: seconds * 10 }) },
  });
  assert.equal(custom.modelAt(2).spec.yawDeg, 20);
  assert.equal(custom.modelAt(2).spec.poseName, 'look-up');
  const { meshes } = characterLayers['gen:character'].render({}, {
    options: { seed: 42, time: 3, behavior: { type: 'walk-path', path: [[5, 7], [5, 13]], speed: 1 } },
  }, {}, 'walker');
  assert.equal(meshes[0].foundation.rings[0][0][1] + meshes[0].foundation.rings[0][2][1], 20);
  assert.ok(meshes.every(mesh => mesh.fixedCharacter && mesh.name.startsWith('walker--')));
});

test('stock Constructive3D channels animate seeded paths, headings and limb poses', () => {
  const render = (id, behavior, time = 0) => characterLayers['gen:character'].render({}, {
    options: { seed: 42, time, behavior },
  }, {}, id).meshes;
  const path = { type: 'walk-path', path: [[5, 7], [5, 13], [8, 13]], speed: 1 };
  const meshes = [...render('walker', path, 3), ...render('wanderer', 'wander'), ...render('seated', 'sit')];
  const materials = Object.fromEntries(meshes.filter(mesh => mesh.material).map(({ material }) => [
    material, { baseColorTexture: 'fixture.png' },
  ]));
  const text = serializeObjects(meshes, materials, { root: 'stage' });
  const compiled = compileScene({ path: 'npc.c3d', text });
  assert.equal(compiled.diagnostics, undefined, JSON.stringify(compiled.diagnostics));
  const objectsAt = frame => {
    const evaluated = evaluateFrame(compiled.value, frame);
    assert.equal(evaluated.diagnostics, undefined, JSON.stringify(evaluated.diagnostics));
    return new Map(evaluated.value.objects.map(object => [object.path, object]));
  };
  const initial = objectsAt(0);
  const advanced = objectsAt(30);
  const location = object => object.worldMatrix.slice(12, 15);
  assert.deepEqual(location(initial.get('/obj/walker-motion')), [5, 0, 10]);
  assert.deepEqual(location(advanced.get('/obj/walker-motion')), [5, 0, 11]);
  const corner = objectsAt(90).get('/obj/walker-motion');
  assert.equal(corner.parameters.ry, 90);
  assert.equal(objectsAt(270).get('/obj/walker-motion').parameters.ry, 180);
  for (const part of ['arm-l', 'thigh-l', 'shin-l']) {
    const joint = `/obj/walker-motion-${part}`;
    assert.notDeepEqual(initial.get(joint).localMatrix, advanced.get(joint).localMatrix);
  }
  assert.notDeepEqual(location(initial.get('/obj/wanderer-motion')), location(advanced.get('/obj/wanderer-motion')));
  const seated = meshes.find(mesh => mesh.name.startsWith('seated--')).name;
  assert.deepEqual(initial.get(`/obj/${seated}`).worldMatrix, advanced.get(`/obj/${seated}`).worldMatrix);
  assert.deepEqual(location(objectsAt(540).get('/obj/walker-motion')), [5, 0, 10]);
});

test('animated scene nodes honor an absolute baseY over sloped terrain', () => {
  const heightfield = { columns: 2, rows: 2, origin: [0, -2], spacing: [8, 4], heights: [0, 4, 4, 8] };
  const behavior = { type: 'walk-path', path: [[0, 0], [4, 0]], speed: 1 };
  const meshes = (id, options) => characterLayers['gen:character'].render({ heightfield }, {
    options: { behavior, ...options },
  }, {}, id).meshes;
  const compiled = compileScene({ path: 'sloped-walk.c3d',
    text: serializeObjects([...meshes('fixed', { baseY: 0 }), ...meshes('terrain', {})], materials),
  });
  assert.equal(compiled.diagnostics, undefined, JSON.stringify(compiled.diagnostics));
  const pathAt = (frame, id) => evaluateFrame(compiled.value, frame).value.objects
    .find(object => object.path === `/obj/${id}-motion`).worldMatrix.slice(12, 15);
  assert.deepEqual(pathAt(0, 'fixed'), [0, 0, 0]);
  assert.deepEqual(pathAt(60, 'fixed'), [2, 0, 0]);
  assert.deepEqual(pathAt(0, 'terrain'), [0, 2, 0]);
  assert.deepEqual(pathAt(60, 'terrain'), [2, 3, 0]);
});

test('registered cars have a driver unless driverless, and passengers respect explicit seat capacity', () => {
  const driverless = ['waymo-i-pace', 'zoox-shuttle', 'cruise-hatchback'];
  for (const type of CAR_TYPES) {
    const { model } = new CarAsset({ type, seed: 42 });
    assert.equal(model.occupants.filter(worker => worker.role === 'driver').length, driverless.includes(type) ? 0 : 1, type);
    assert.equal(new Set(model.occupants.map(worker => worker.seat)).size, model.occupants.length);
    assert.ok(model.occupants.length <= model.spec.seats.length);
  }
  const crew = seed => buildVehicle({ archetype: 'waymo-i-pace', seed }).occupants;
  assert.deepEqual(crew(42), crew(42));
  const counts = new Set(Array.from({ length: 12 }, (_, seed) => crew(seed).length));
  assert.ok(counts.has(0));
  assert.ok([...counts].some(count => count > 0));
  assert.deepEqual(buildVehicle({ archetype: 'twin-peaks-chopper' }).occupants, []);
});

test('occupants inherit rigid vehicle transforms and share the vehicle terrain foundation', () => {
  const base = buildVehicle({ archetype: 'coastal-convertible', seed: 123 });
  const moved = buildVehicle({ archetype: 'coastal-convertible', seed: 123,
    position: [12, -4], baseY: 3, yawDeg: 90, scale: 1.15 });
  assert.deepEqual(base.occupants, moved.occupants);
  const face = model => model.meshes.find(mesh => mesh.name === `${model.occupants[0].id}--npc-face`);
  const [x, y, z] = face(base).geometry.positions;
  const got = face(moved).geometry.positions.slice(0, 3);
  const expected = [12 + z * 1.15, 3 + y * 1.15, -4 - x * 1.15];
  assert.ok(got.every((coordinate, i) => Math.abs(coordinate - expected[i]) < 1e-6));
  assert.equal(face(moved).foundation, moved.meshes[0].foundation);
});
