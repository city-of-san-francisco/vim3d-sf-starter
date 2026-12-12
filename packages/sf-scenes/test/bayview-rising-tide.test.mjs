import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@vim3d/core';
import { Vim3DWorld } from '@vim3d/threejs';
import { Box3 } from 'three';
import { buildScene, sceneEntries } from '../src/scene.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';

const name = 'bayview-rising-tide';
const contexts = tileBuilders.contexts();

function value(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

async function compile(options) {
  const text = await buildScene(name, (await sceneEntries()).get(name), options);
  return value(compileScene({ path: `${name}.vim3d`, text }, { contexts }));
}

function closeTo(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);
}

test('the tide drives water, depth colour, staged warning lights and waterline cameras through the stored graph', async () => {
  const compiled = await compile({ offline: true });
  assert.deepEqual(tileBuilders.bindings(compiled), []);
  const scene = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled))), { contexts }));
  for (const [frame, depth, color, flynn, booster] of [
    [240, 6, [0.31, 0.035, 0.39], 1500, 1800],
    [0, 0, [0.02, 0.14, 0.50], 0, 0],
    [120, 3, [0.02, 0.48, 0.50], 1500, 0],
    [300, 6, [0.31, 0.035, 0.39], 1500, 1800],
  ]) {
    const snapshot = value(evaluateFrame(scene, frame));
    const object = id => snapshot.objects.find(({ path }) => path === `/obj/${id}`);
    const water = object('water');
    closeTo(snapshot.channels['/ch/tide/value'], depth);
    closeTo(water.parameters.ty + 0.4, depth);
    color.forEach((component, i) => closeTo(water.material.diffuse[i], component));

    for (const [station, intensity] of [['flynn', flynn], ['booster', booster]]) {
      assert.equal(object(`${station}-warning`).light.intensity, intensity);
      assert.equal(Boolean(object(`${station}-beacon`).material.emission), intensity > 0);
      const marker = object(`${station}-waterline`);
      const apron = object(`${station}-apron`);
      const { position, direction } = object(`${station}-waterline-camera`).camera;
      closeTo(marker.worldMatrix[13], depth);
      assert.ok(marker.parameters.tz > apron.parameters.tz + 10 * apron.parameters.sz);
      closeTo(position[1], depth + 11);
      const aim = marker.worldMatrix.slice(12, 15).map((coordinate, i) => coordinate - position[i]);
      const distance = Math.hypot(...aim);
      direction.forEach((component, i) => closeTo(component, aim[i] / distance));
    }
  }
});

test('the PS2 build applies the shared sunset look without changing the tide', async () => {
  const standardScene = await compile({ offline: true });
  const ps2Scene = await compile({ offline: true, style: 'ps2' });
  const standard = value(evaluateFrame(standardScene, 120));
  const ps2 = value(evaluateFrame(ps2Scene, 120));
  assert.equal(standard.displayTransform, 'agx');
  assert.equal(standard.world.sky, true);
  assert.equal(standard.world.skyLighting, true);
  assert.equal(ps2.displayTransform, 'standard');
  assert.equal(ps2.world.sky, false);
  assert.equal(ps2.world.skyLighting, false);
  assert.ok(ps2.world.haze.density > 0);
  assert.deepEqual(ps2Scene.view.backgroundColor, [0.66, 0.32, 0.23]);
  assert.deepEqual(ps2.channels, standard.channels);
  const world = new Vim3DWorld();
  world.apply(ps2.world);
  assert.ok(world.group.getObjectByName('@world/ambient').intensity > 0);
});

test('the optional DataSF context streams buildings without being needed for tide evaluation', async () => {
  const scene = await compile();
  const bindings = tileBuilders.bindings(scene);
  assert.equal(bindings.length, 1);
  const [binding] = bindings;
  const { config, props } = binding;
  const url = new URL(config.url);
  assert.equal(url.hostname, 'data.sf.gov');
  assert.equal(url.pathname, '/resource/ynuv-fyni.geojson');
  const feature = {
    id: 'upland-example', type: 'Feature', properties: { sf16_bldgid: 'upland-example', hgt_median_m: 10 },
    geometry: { type: 'Polygon', coordinates: [[
      [-122.393, 37.746], [-122.3929, 37.746], [-122.3929, 37.7461], [-122.393, 37.7461], [-122.393, 37.746],
    ]] },
  };
  const group = await binding.build({ features: [feature] }, { origin: config.origin, props });
  const building = group.getObjectByName('building-upland-example--facade');
  assert.ok(building);
  closeTo(new Box3().setFromObject(building).min.y, 7);
  closeTo(value(evaluateFrame(scene, 120)).channels['/ch/tide/value'], 3);
});
