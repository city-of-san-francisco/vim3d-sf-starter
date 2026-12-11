import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { readTerrarium } from '@vim3d/tiles';
import { Scene, ShaderLib } from 'three';
import { createCityDriveHorizon, readCityDriveHorizon } from '../src/city-drive-horizon.mjs';
import { cityDriveLandmarkSpecs, createCityDriveLandmarks, isStreamedLandmarkFootprint } from '../src/city-drive-landmarks.mjs';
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

test('horizon hills and water are covered only by loaded street cells', async () => {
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
  assert.equal(water.position.y, -21.5);
  assert.equal(terrain.geometry.index.count, 6);
  function coverage(mesh) {
    const shader = { ...ShaderLib.lambert, uniforms: {} };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /texture2D\(localCoverage.*discard/);
    return shader.uniforms.localCoverage.value;
  }
  const mask = coverage(water);
  assert.equal(coverage(terrain), mask);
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
