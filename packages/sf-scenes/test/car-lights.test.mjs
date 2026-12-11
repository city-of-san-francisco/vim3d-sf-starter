import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR_TYPES, CarAsset } from '../src/vehicles/car-asset.mjs';
import {
  AUTO_HEADLIGHT_DAYLIGHT, AUTO_INTERIOR_DAYLIGHT, carLampPlacement, carLightLevels, lampRole,
} from '../src/vehicles/car-lights.mjs';
import { carGeometryBatches, createCarVisual } from '../src/vehicles/car-visual.mjs';

test('auto car lights follow daylight and manual modes override it', () => {
  assert.deepEqual(carLightLevels(), { headlights: false, interior: false });
  assert.deepEqual(carLightLevels({}, 0), { headlights: true, interior: true });
  const dusk = (AUTO_HEADLIGHT_DAYLIGHT + AUTO_INTERIOR_DAYLIGHT) / 2;
  assert.deepEqual(carLightLevels({}, dusk), { headlights: true, interior: false });
  assert.deepEqual(carLightLevels({ headlights: 'off', interior: 'off' }, 0), { headlights: false, interior: false });
  assert.deepEqual(carLightLevels({ headlights: 'on', interior: 'on' }, 1), { headlights: true, interior: true });
  assert.throws(() => carLightLevels({ headlights: 'bright' }), /Unknown car light mode/);
});

test('lamp roles come from vehicle mesh slots', () => {
  assert.equal(lampRole('sunset-sedan--light'), 'headlight');
  assert.equal(lampRole('sunset-sedan--tail'), 'tail');
  assert.equal(lampRole('sunset-sedan--interior'), 'interior');
  assert.equal(lampRole('sunset-sedan--paint'), undefined);
  assert.equal(lampRole('sunset-sedan--glass'), 'window');
  assert.equal(lampRole('coastal-convertible--glass', 0.24), undefined);
});

test('every car asset batches headlights and tail lights for the night', () => {
  for (const type of CAR_TYPES) {
    const { model } = new CarAsset({ type });
    const lamps = new Set(carGeometryBatches(model).map(({ lamp }) => lamp).filter(Boolean));
    assert.ok(lamps.has('headlight') && lamps.has('tail'), `${type}: ${[...lamps]}`);
    const { beam, cabin } = carLampPlacement(model);
    const { min, max } = model.stats.bounds;
    assert.ok(beam.position[2] > max[2] - 0.3, `${type} beam starts at the nose`);
    assert.ok(beam.target[2] > beam.position[2] + 5 && beam.target[1] < beam.position[1], `${type} beam aims down the road`);
    assert.ok(cabin[1] > min[1] && cabin[1] < max[1] + 0.5, `${type} cabin light sits in the car`);
  }
});

test('car visual switches lamp glow and beams without changing its light count', () => {
  const asset = new CarAsset({ type: 'sunset-sedan' });
  const visual = createCarVisual(asset);
  try {
    const lights = [];
    visual.root.traverse(object => { if (object.isLight) lights.push(object); });
    assert.deepEqual(lights.map(({ name }) => name).sort(), ['car-headlight-beam', 'car-interior-light']);
    const glow = role => visual.root.children[0].children.find(mesh => mesh.userData.lamp === role).material.emissiveIntensity;
    assert.equal(glow('headlight'), 0);
    assert.ok(lights.every(light => light.intensity === 0));
    visual.setLights({ headlights: true, interior: false });
    assert.ok(glow('headlight') > 1 && glow('tail') > 0);
    assert.ok(lights.find(({ name }) => name === 'car-headlight-beam').intensity > 0);
    assert.equal(lights.find(({ name }) => name === 'car-interior-light').intensity, 0);
    asset.configure({ type: 'mission-van' });
    visual.sync();
    assert.ok(glow('headlight') > 1, 'lights stay on across a car swap');
    assert.equal(glow('window'), 0);
    visual.setLights({ headlights: false, interior: true });
    assert.equal(glow('headlight'), 0);
    assert.ok(glow('window') > 0, 'enclosed cabins show their light through the windows');
    assert.ok(lights.find(({ name }) => name === 'car-interior-light').intensity > 0);
  } finally {
    visual.dispose();
  }
});
