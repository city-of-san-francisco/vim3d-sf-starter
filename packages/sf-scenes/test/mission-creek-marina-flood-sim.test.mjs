import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@constructive-3d/core';
import { buildScene, sceneEntries } from '../src/scene.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import { marinaFloodSimName } from '../src/flood/marina-sim.mjs';
import { missionCreekFloodSimName } from '../src/flood/mission-creek-sim.mjs';

const contexts = tileBuilders.contexts();

function value(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

async function compile(name, options) {
  const entries = await sceneEntries();
  assert.ok(entries.has(name), `Scene ${name} should be registered`);
  const text = await buildScene(name, entries.get(name), options);
  return value(compileScene({ path: `${name}.c3d`, text }, { contexts }));
}

const obj = (snap, id) => snap.objects.find(({ path }) => path === `/obj/${id}`);

test('Mission Creek flood sim drives surge, lag, spring buoy, depth color ramps, bulkheads, gauges, and channel chase camera', async () => {
  const compiled = await compile(missionCreekFloodSimName, { offline: true });
  assert.deepEqual(tileBuilders.bindings(compiled), []);
  const scene = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled))), { contexts }));

  const f0 = value(evaluateFrame(scene, 0));
  const f100 = value(evaluateFrame(scene, 100));
  const f200 = value(evaluateFrame(scene, 200));
  const f300 = value(evaluateFrame(scene, 300));

  // Primary surge elevation hits authored scenario milestones at frames 0, 100, 200, and 300.
  assert.ok(Math.abs(f0.channels['/ch/surge/value'] - 0.95) < 1e-6);
  assert.ok(Math.abs(f100.channels['/ch/surge/value'] - 2.60) < 0.01);
  assert.ok(Math.abs(f200.channels['/ch/surge/value'] - 3.70) < 0.01);
  assert.ok(Math.abs(f300.channels['/ch/surge/value'] - 4.60) < 1e-6);

  // Lagged seepage trails the rising surge during ascent, and spring buoy follows live water-msl.
  assert.ok(f200.channels['/ch/surge-lag/value'] < f200.channels['/ch/surge/value']);
  assert.ok(f300.channels['/ch/buoy-heave/value'] > f0.channels['/ch/buoy-heave/value'] + 3.0);

  // Water surface top follows water-msl while lagged inland seepage trails on the western flats.
  const water0 = obj(f0, 'water-surge');
  const water200 = obj(f200, 'water-surge');
  const water300 = obj(f300, 'water-surge');
  const seepage200 = obj(f200, 'water-seepage');
  assert.ok(Math.abs((water0.parameters.ty + 0.5) - f0.channels['/ch/water-msl/value']) < 1e-6);
  assert.ok(water300.parameters.ty > water0.parameters.ty + 3.0);
  assert.ok(water300.material.diffuse[3] < water0.material.diffuse[3]);
  assert.ok(seepage200.parameters.ty < water200.parameters.ty);

  // Channel bulkhead shifts from safe emerald at frame 0 to breach crimson at frame 300.
  const bulkhead0 = obj(f0, 'bulkhead-north');
  const bulkhead300 = obj(f300, 'bulkhead-north');
  assert.ok(bulkhead0.material.diffuse[1] > bulkhead0.material.diffuse[0]);
  assert.ok(bulkhead300.material.diffuse[0] > bulkhead300.material.diffuse[1]);

  // Tide-gauge warning lights trigger in staged crest order (third-st/fourth-st by f=100, houseboats by f=200).
  assert.ok(obj(f100, 'third-st-warning').light.intensity > 0);
  assert.ok(obj(f100, 'fourth-st-warning').light.intensity > 0);
  assert.equal(obj(f100, 'houseboats-warning').light.intensity, 0);
  assert.ok(obj(f200, 'houseboats-warning').light.intensity > 0);
  for (const station of ['third-st', 'fourth-st', 'houseboats']) {
    assert.equal(obj(f0, `${station}-warning`).light.intensity, 0);
    assert.equal(obj(f300, `${station}-warning`).light.intensity, 1800);
    const marker300 = obj(f300, `${station}-waterline`);
    assert.ok(Math.abs(marker300.worldMatrix[13] - (water300.parameters.ty + 0.5)) < 1e-6);
  }

  // Animated channel-chase camera sweeps SW along Mission Creek and tracks rising fourth-st-waterline.
  const cam0 = obj(f0, 'channel-chase').camera;
  const cam300 = obj(f300, 'channel-chase').camera;
  assert.ok(cam300.position[0] < cam0.position[0] - 300);
  assert.ok(cam300.position[2] > cam0.position[2] + 250);
  assert.ok(cam300.position[1] > cam0.position[1] + 3.0);
});

test('Marina flood sim drives surge, lag, spring buoy, depth color ramps, seawall, gauges, and seawall chase camera', async () => {
  const compiled = await compile(marinaFloodSimName, { offline: true });
  assert.deepEqual(tileBuilders.bindings(compiled), []);
  const scene = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled))), { contexts }));

  const f0 = value(evaluateFrame(scene, 0));
  const f100 = value(evaluateFrame(scene, 100));
  const f200 = value(evaluateFrame(scene, 200));
  const f300 = value(evaluateFrame(scene, 300));

  assert.ok(Math.abs(f0.channels['/ch/surge/value'] - 0.95) < 1e-6);
  assert.ok(Math.abs(f100.channels['/ch/surge/value'] - 2.60) < 0.01);
  assert.ok(Math.abs(f200.channels['/ch/surge/value'] - 3.70) < 0.01);
  assert.ok(Math.abs(f300.channels['/ch/surge/value'] - 4.60) < 1e-6);

  assert.ok(f200.channels['/ch/surge-lag/value'] < f200.channels['/ch/surge/value']);
  assert.ok(f300.channels['/ch/buoy-heave/value'] > f0.channels['/ch/buoy-heave/value'] + 3.0);

  const water0 = obj(f0, 'water-surge');
  const water200 = obj(f200, 'water-surge');
  const water300 = obj(f300, 'water-surge');
  const seepage200 = obj(f200, 'water-seepage');
  assert.ok(Math.abs((water0.parameters.ty + 0.5) - f0.channels['/ch/water-msl/value']) < 1e-6);
  assert.ok(water300.parameters.ty > water0.parameters.ty + 3.0);
  assert.ok(water300.material.diffuse[3] < water0.material.diffuse[3]);
  assert.ok(seepage200.parameters.tz > water200.parameters.tz);
  assert.ok(seepage200.parameters.ty < water200.parameters.ty);

  const seawall0 = obj(f0, 'seawall-west');
  const seawall300 = obj(f300, 'seawall-west');
  assert.ok(seawall0.material.diffuse[1] > seawall0.material.diffuse[0]);
  assert.ok(seawall300.material.diffuse[0] > seawall300.material.diffuse[1]);

  // Staged crest order: st-francis & yacht-harbor trigger by f=100, marina-green by f=200.
  assert.ok(obj(f100, 'st-francis-warning').light.intensity > 0);
  assert.ok(obj(f100, 'yacht-harbor-warning').light.intensity > 0);
  assert.equal(obj(f100, 'marina-green-warning').light.intensity, 0);
  assert.ok(obj(f200, 'marina-green-warning').light.intensity > 0);
  for (const station of ['st-francis', 'yacht-harbor', 'marina-green']) {
    assert.equal(obj(f0, `${station}-warning`).light.intensity, 0);
    assert.equal(obj(f300, `${station}-warning`).light.intensity, 1800);
    const marker300 = obj(f300, `${station}-waterline`);
    assert.ok(Math.abs(marker300.worldMatrix[13] - (water300.parameters.ty + 0.5)) < 1e-6);
  }

  // Animated seawall-chase camera sweeps east along the Marina seawall and tracks rising yacht-harbor-waterline.
  const cam0 = obj(f0, 'seawall-chase').camera;
  const cam300 = obj(f300, 'seawall-chase').camera;
  assert.ok(cam300.position[0] > cam0.position[0] + 500);
  assert.ok(cam300.position[1] > cam0.position[1] + 3.0);
});

test('Mission Creek and Marina flood sims support --style ps2 without altering surge channels', async () => {
  for (const name of [missionCreekFloodSimName, marinaFloodSimName]) {
    const standard = value(evaluateFrame(await compile(name, { offline: true }), 200));
    const ps2 = value(evaluateFrame(await compile(name, { offline: true, style: 'ps2' }), 200));
    assert.equal(standard.displayTransform, 'agx');
    assert.equal(ps2.displayTransform, 'standard');
    assert.deepEqual(ps2.channels, standard.channels);
  }
});
