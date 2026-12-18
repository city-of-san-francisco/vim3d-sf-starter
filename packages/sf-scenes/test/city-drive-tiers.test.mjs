import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { Heightfield } from '@constructive-3d/core';
import { Constructive3DViewControls } from '@constructive-3d/threejs/esm/controls.js';
import { readTerrarium } from '@constructive-3d/tiles';
import { Box3, BoxGeometry, EqualStencilFunc, KeepStencilOp, Mesh, PerspectiveCamera, ReplaceStencilOp, Scene, ShaderLib } from 'three';
import { cityDriveBounds, defaultDriveRadius } from '../src/city-drive-config.mjs';
import { createCityDriveHorizon, readCityDriveHorizon } from '../src/city-drive-horizon.mjs';
import { cityDriveLandmarkSpecs, createCityDriveLandmarks, isStreamedLandmarkFootprint } from '../src/city-drive-landmarks.mjs';
import { driveTilesAt } from '../src/city-drive-tiles.mjs';
import { SF_NEIGHBORHOODS } from '../src/teleport.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const triangles = group => group.children.reduce((count, { geometry }) =>
  count + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0);

test('city landmarks use fewer triangles at a distance, detail up close, and no draw beyond their radius', () => {
  const scene = new Scene();
  let local;
  const tier = createCityDriveLandmarks(scene, {
    localHeight: () => local, horizonHeight: () => 12, seaLevel: () => -23,
  });
  for (const spec of cityDriveLandmarkSpecs) {
    const { id, radius, detail, spans } = spec;
    const [x, z] = spans ? spans[0][0] : [spec.x, spec.z];
    const root = scene.getObjectByName(id);
    assert.ok(radius >= 4000 && radius <= 8000);
    tier.update(x + radius + 2000, z);
    assert.equal(root.visible, false);
    tier.update(x + detail + 100, z);
    assert.equal(root.visible, true);
    const [distant] = root.children;
    assert.equal(distant.name, 'distant');
    tier.update(x, z);
    const [near] = root.children;
    assert.equal(near.name, 'detail');
    assert.ok(triangles(near) > 2 * triangles(distant), id);
    assert.equal(root.position.y, (spans ? -23 : 12) + (spec.offset ?? 0));
    local = 3;
    tier.update(x, z);
    assert.equal(root.position.y, (spans ? -23 : 3) + (spec.offset ?? 0));
    local = undefined;
    tier.update(x + detail + 100, z);
    assert.equal(root.children[0], distant);
  }
  tier.dispose();
  assert.equal(scene.children.length, 0);
});

test('the terrain-seated Sutro Tower keeps its full-height crown and pulses its beacons in the explorer', () => {
  const scene = new Scene();
  const spec = cityDriveLandmarkSpecs.find(({ id }) => id === 'sutro-tower');
  const tier = createCityDriveLandmarks(scene, {
    localHeight: () => 254, horizonHeight: () => 0, seaLevel: () => 0, specs: [spec],
  });
  tier.update(spec.x, spec.z, 0);
  const tower = scene.getObjectByName(spec.id);
  const bounds = new Box3().setFromObject(tower);
  assert.ok(Math.abs(bounds.max.y - (254 + 297.8)) < 0.01);
  assert.ok(bounds.min.y < 254);
  assert.ok(tower.getObjectByName('sutro-tower--crossarms'));
  assert.ok(tower.getObjectByName('sutro-tower--decks'));
  const { material } = tower.getObjectByName('sutro-tower--beacons');
  const brightest = material.emissiveIntensity;
  tier.update(spec.x, spec.z, 0.5 / 0.7);
  assert.ok(brightest > 1 && material.emissiveIntensity < 1);
  tier.dispose();
});

test('only local footprints covering a tier-owned skyline anchor are replaced', () => {
  const { anchor: [x, y] } = cityDriveLandmarkSpecs.find(({ id }) => id === 'salesforce-tower');
  const ring = [[x - 0.0001, y - 0.0001], [x + 0.0001, y - 0.0001],
    [x + 0.0001, y + 0.0001], [x - 0.0001, y + 0.0001]];
  assert.equal(isStreamedLandmarkFootprint([ring]), true);
  assert.equal(isStreamedLandmarkFootprint([ring.map(([lon, lat]) => [lon + 0.001, lat])]), false);
});

test('the default horizon stays in the Terrarium request budget and uses the street-tier datum', async () => {
  const coarse = terrariumTile(() => -35);
  const reference = terrariumTile(() => 21);
  const tiles = [];
  const signal = new AbortController().signal;
  const data = await readCityDriveHorizon(signal, undefined, (config, options) =>
    readTerrarium(config, { ...options, fetch: async url => {
      tiles.push(url);
      return new Response(config.zoom === 14 ? reference : coarse);
    } }));
  const zoom11 = tiles.filter(url => url.includes('/11/'));
  assert.ok(zoom11.length > 1 && zoom11.length <= 24);
  assert.equal(new Set(tiles).size, tiles.length);
  assert.equal(data.sea, -21);
  assert.ok(Math.abs(data.field.sampleHeight(10_000, 10_000) - data.sea) < 1e-9);
});

test('horizon terrain honors resident street cells and only fills seams over visible fallback water', async () => {
  const scene = new Scene();
  const data = await readCityDriveHorizon(new AbortController().signal, undefined, async config => config.zoom === 14
    ? { datum: 21 } : { datum: 30, grid: { columns: 2, rows: 2,
      extent: [-1000, -1000, 1000, 1000], heights: [-40, 0, 10, 20] } });
  const horizon = createCityDriveHorizon(scene, { load: async () => data });
  await setImmediate();
  assert.equal(horizon.heightAt(-1000, -1000), -21);
  assert.equal(horizon.heightAt(1000, 1000), 29);
  const water = scene.getObjectByName('bay-water');
  const terrain = scene.getObjectByName('horizon-terrain');
  const fill = scene.getObjectByName('horizon-seam-fill');
  assert.equal(water.position.y, -21.5);
  assert.equal(terrain.geometry.index.count, 6);
  assert.equal(fill.geometry, terrain.geometry);
  assert.ok(terrain.parent.renderOrder > 0);
  assert.ok(terrain.renderOrder < water.renderOrder && water.renderOrder < fill.renderOrder);
  assert.equal(water.material.stencilWrite, true);
  assert.equal(water.material.stencilZPass, ReplaceStencilOp);
  assert.equal(water.material.stencilZFail, KeepStencilOp);
  assert.equal(fill.material.stencilWrite, true);
  assert.equal(fill.material.stencilFunc, EqualStencilFunc);
  assert.equal(fill.material.stencilRef, water.material.stencilRef);
  assert.equal(fill.material.stencilWriteMask, 0);
  assert.equal(fill.material.depthWrite, false);
  function coverage(mesh, inside) {
    const shader = { ...ShaderLib.lambert, uniforms: {} };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /if \(covered != horizonFill\) discard/);
    assert.equal(shader.uniforms.horizonFill.value, inside);
    return shader.uniforms.localCoverage.value;
  }
  const mask = coverage(terrain, false);
  assert.equal(coverage(water, false), mask);
  assert.equal(coverage(fill, true), mask);
  horizon.setLocalTile('0/0', true);
  assert.equal(mask.image.data.filter(value => value === 255).length, 1);
  horizon.setLocalTile('0/0', false);
  assert.ok(mask.image.data.every(value => value === 0));
  horizon.dispose();
  assert.equal(scene.children.length, 0);

  const flat = createCityDriveHorizon(scene, { flat: true, load: () => assert.fail('flat mode requested a DEM') });
  assert.equal(scene.getObjectByName('horizon-terrain'), undefined);
  flat.dispose();
});

test('Free Fly frames local scenery at Nob Hill without fitting the horizon or distant landmarks', async () => {
  const scene = new Scene();
  const { x, z } = SF_NEIGHBORHOODS.find(({ id }) => id === 'nob-hill').scene;
  const local = new Mesh(new BoxGeometry(900, 70, 900));
  local.position.set(x, 10, z);
  scene.add(local);
  const field = new Heightfield({ columns: 2, rows: 2, extent: [-24_000, -24_000, 24_000, 24_000],
    heights: [0, 0, 200, 200] });
  const horizon = createCityDriveHorizon(scene, { load: async () => ({ field, sea: 0 }) });
  await setImmediate();
  assert.ok(scene.getObjectByName('horizon-terrain'));

  let camera = new PerspectiveCamera(45, 1.52, 0.3, 30_000);
  camera.position.set(x + 80, 130, z + 80);
  camera.lookAt(x - 1000, 60, z - 700);
  const landmarks = createCityDriveLandmarks(scene, {
    localHeight: () => 0, horizonHeight: horizon.heightAt, seaLevel: horizon.seaLevel,
  });
  landmarks.update(camera.position.x, camera.position.z);
  const bridge = scene.getObjectByName('golden-gate-bridge');
  assert.equal(bridge.children[0].name, 'distant');
  assert.equal(bridge.visible, true);
  const element = Object.assign(new EventTarget(), { style: {} });
  const controls = new Constructive3DViewControls({
    adapter: { scene, world: {} },
    addRenderHook: () => () => {},
    getRenderCamera: () => camera,
    setViewCamera: view => { camera = view; },
    redraw() {},
  }, element, { preset: 'game', keyTarget: element });
  const frame = Object.assign(new Event('keydown', { cancelable: true }), { key: 'f', code: 'KeyF' });
  element.dispatchEvent(frame);
  assert.ok(frame.defaultPrevented);
  assert.deepEqual(controls.getView().target, [x, 10, z]);
  assert.ok(camera.position.distanceTo(local.position) < 2000);
  assert.ok(driveTilesAt(camera.position.x, camera.position.z, defaultDriveRadius, cityDriveBounds).length > 0);
  landmarks.update(camera.position.x, camera.position.z);
  assert.equal(bridge.visible, true);
  assert.equal(camera.far, 30_000);
  controls.dispose();
  landmarks.dispose();
  horizon.dispose();
  local.geometry.dispose();
  local.material.dispose();
});
