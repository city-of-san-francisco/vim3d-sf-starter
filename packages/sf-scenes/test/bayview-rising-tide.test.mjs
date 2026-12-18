import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@constructive-3d/core';
import { Constructive3DThreeScene, Constructive3DViewControls, Constructive3DWorld } from '@constructive-3d/threejs';
import { Box3 } from 'three';
import { buildScene, sceneEntries } from '../src/scene.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'bayview-rising-tide';
const contexts = tileBuilders.contexts();

function value(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

async function compile(options) {
  const text = await buildScene(name, (await sceneEntries()).get(name), options);
  return value(compileScene({ path: `${name}.c3d`, text }, { contexts }));
}

function closeTo(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);
}

test('the tide drives water, depth colour, staged warning lights and waterline cameras through the stored graph', async () => {
  const compiled = await compile({ offline: true });
  assert.deepEqual(tileBuilders.bindings(compiled), []);
  const scene = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled))), { contexts }));
  for (const [frame, depth, color, flynn, booster] of [
    [240, 6, [0.008, 0.075, 0.24, 0.48], 1500, 1800],
    [0, 0, [0.02, 0.14, 0.50, 0.88], 0, 0],
    [120, 3, [0.02, 0.48, 0.50, 0.68], 1500, 0],
    [300, 6, [0.008, 0.075, 0.24, 0.48], 1500, 1800],
  ]) {
    const snapshot = value(evaluateFrame(scene, frame));
    const object = id => snapshot.objects.find(({ path }) => path === `/obj/${id}`);
    const water = object('water');
    closeTo(snapshot.channels['/ch/tide/value'], depth);
    closeTo(water.parameters.ty + 0.4, depth);
    color.forEach((component, i) => closeTo(water.material.diffuse[i], component));

    for (const [station, intensity, clearance] of [['flynn', flynn, 58], ['booster', booster, 24]]) {
      assert.equal(object(`${station}-warning`).light.intensity, intensity);
      assert.equal(Boolean(object(`${station}-beacon`).material.emission), intensity > 0);
      const marker = object(`${station}-waterline`);
      const deck = object(`${station}-deck`);
      const { position, direction } = object(`${station}-waterline-camera`).camera;
      closeTo(marker.worldMatrix[13], depth);
      assert.ok(marker.parameters.tz + 10 * marker.parameters.sz < deck.worldMatrix[14]);
      closeTo(position[1], depth + clearance);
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
  assert.ok(standard.world.daylight > 0 && standard.world.daylight < 1);
  assert.ok(!ps2.objects.some(({ path }) => path === '/obj/sunset'));
  assert.equal(ps2.displayTransform, 'standard');
  assert.equal(ps2.world.sky, false);
  assert.equal(ps2.world.skyLighting, false);
  assert.ok(ps2.world.haze.density > 0);
  assert.deepEqual(ps2Scene.view.backgroundColor, [0.66, 0.32, 0.23]);
  assert.deepEqual(ps2.channels, standard.channels);
  const world = new Constructive3DWorld();
  world.apply(ps2.world);
  assert.ok(world.group.getObjectByName('@world/ambient').intensity > 0);
});

test('the first overview drag orbits the creek rather than the sky', async () => {
  const scene = await compile({ offline: true });
  const adapter = new Constructive3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const element = Object.assign(new EventTarget(), { style: {}, clientHeight: 540, focus() {} });
  const controls = new Constructive3DViewControls({
    adapter,
    addRenderHook: () => () => {},
    getRenderCamera: () => adapter.getCamera('/obj/overview'),
    setViewCamera() {},
    redraw() {},
  }, element, { keyTarget: element });
  try {
    const pointer = (type, clientX) => element.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
      button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, clientX, clientY: 270,
    }));
    pointer('pointerdown', 480);
    pointer('pointermove', 500);
    const [x, y, z] = controls.getView().target;
    assert.ok(Math.hypot(x + 55, y - 2, z - 27) < 150, `orbit target: ${[x, y, z]}`);
  } finally {
    controls.dispose();
    adapter.dispose();
  }
});

test('the optional DataSF context streams streets and buildings on the Terrarium terrain', async () => {
  const tile = terrariumTile(() => 12);
  const fetchTile = async () => new Response(tile);
  const scene = await compile({ fetchTile });
  const bindings = tileBuilders.bindings(scene);
  assert.equal(bindings.length, 2);
  const binding = bindings.find(({ config }) => new URL(config.url).pathname === '/resource/ynuv-fyni.geojson');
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
  closeTo(new Box3().setFromObject(building).min.y, 12);
  closeTo(value(evaluateFrame(scene, 120)).channels['/ch/tide/value'], 3);

  const requests = [];
  const baked = await compile({ fetchTile, bakeLive: true, fetchPage: async url => {
    requests.push(new URL(url).pathname);
    return Response.json({ type: 'FeatureCollection', features: new URL(url).pathname === '/resource/ynuv-fyni.geojson'
      ? [feature] : [] });
  } });
  assert.equal(tileBuilders.bindings(baked).length, 0);
  assert.equal(new Set(requests).size, 2);
  const frame = value(evaluateFrame(baked, 120));
  assert.ok(frame.objects.some(({ path }) => path === '/obj/district-ground'));
  assert.ok(frame.objects.some(({ path }) => path === '/obj/building-upland-example--facade'));
  assert.ok(frame.objects.some(({ path }) => path === '/obj/infra-sep-aeration-basin-basin'));
  closeTo(frame.channels['/ch/tide/value'], 3);

  const flatOptions = { flat: true, fetchTile: () => assert.fail('--flat must not fetch terrain') };
  const flatStream = await compile(flatOptions);
  const flatBinding = tileBuilders.bindings(flatStream).find(({ config }) => config.url === url.href);
  const flatGroup = await flatBinding.build({ features: [feature] }, {
    origin: flatBinding.config.origin, props: flatBinding.props,
  });
  closeTo(new Box3().setFromObject(flatGroup.getObjectByName('building-upland-example--facade')).min.y, -0.5);

  const flatBaked = await compile({ ...flatOptions, bakeLive: true, fetchPage: async url => Response.json({
    type: 'FeatureCollection', features: new URL(url).pathname === '/resource/ynuv-fyni.geojson' ? [feature] : [],
  }) });
  assert.equal(tileBuilders.bindings(flatBaked).length, 0);
  const flatFrame = value(evaluateFrame(flatBaked, 0));
  const flatTerrain = flatFrame.objects.find(({ path }) => path === '/obj/district-ground').proceduralGeometry;
  const lowWater = flatFrame.objects.find(({ path }) => path === '/obj/water');
  const groundHeights = flatTerrain.positions.filter((_, i) => i % 3 === 1);
  assert.ok(groundHeights.every(height => height === -0.5 && height < lowWater.worldMatrix[13]));
  const flatFacade = flatFrame.objects.find(({ path }) => path === '/obj/building-upland-example--facade');
  closeTo(flatFacade.proceduralGeometry.base + flatFacade.worldMatrix[13], -0.5);
});
