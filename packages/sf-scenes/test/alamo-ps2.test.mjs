import assert from 'node:assert/strict';
import test from 'node:test';
import { alamoLayers } from '../src/alamo-ps2.mjs';
import { buildCharacter, buildCorgi } from '../src/characters/index.mjs';
import { localProjection } from '../src/geometry.mjs';
import { ps2Sunset } from '../src/ps2-style.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';

test('PS2 Alamo Square variants share the scene and have distinct cameras', async () => {
  const entries = await sceneEntries();
  const cameras = [];
  const crowds = [];
  for (const name of ['alamo-square-ps2', 'alamo-square-ps2-wide']) {
    const text = await buildScene(name, entries.get(name), { offline: true });
    const frame = checkScene(name, text);
    const paths = frame.objects.map(({ path }) => path);
    assert.equal(paths.filter(path => /^\/obj\/lady-\d+--walls$/.test(path)).length, 6);
    for (const object of ['lady-1--roof', 'lady-6--stairs', 'city--pyramid', 'city--mid-0', 'city--far-0', 'sunset', 'park--path',
      'ped-1--face']) {
      assert.ok(paths.includes(`/obj/${object}`), `missing ${object}`);
    }
    assert.equal(frame.world.sky, false);
    assert.ok(frame.world.haze.density > 0);
    assert.doesNotMatch(text, /geo:tileSource/);
    assert.ok(paths.every(path => !/^\/obj\/(nina|lea|jogger|corgi|blanket|cups)--/.test(path)));
    const mats = paths.filter(path => /^\/obj\/mat-\d+--check-0$/.test(path));
    assert.ok(mats.length >= 3);
    for (const mat of mats) assert.ok(paths.includes(mat.replace('mat-', 'cups-').replace('check-0', 'paper')));
    assert.ok(paths.some(path => /^\/obj\/ped-\d+--fur$/.test(path)));
    crowds.push(paths.filter(path => /^\/obj\/(ped|mat|cups)-/.test(path)));
    cameras.push(text.match(/view camera (\w+)/)[1]);
  }
  assert.deepEqual(cameras, ['Picnic', 'Park']);
  assert.deepEqual(crowds[0], crowds[1]);
});

test('the PS2 capture preset keeps flat lighting without shadow maps or AO', () => {
  assert.deepEqual(ps2Sunset.capture, { size: [480, 270], shadows: false, ambientOcclusion: false });
});

test('the PS2 scene loads bounded DataSF footprints before serializing real extrudes', async () => {
  const name = 'alamo-square-ps2';
  const entries = await sceneEntries();
  const ring = [[-122.43278, 37.77637], [-122.43276, 37.77638], [-122.43274, 37.77639], [-122.43272, 37.77637],
    [-122.43274, 37.77634], [-122.43278, 37.77637]];
  const requests = [];
  const text = await buildScene(name, entries.get(name), { fetchPage: async url => {
    requests.push(new URL(url));
    return Response.json({ type: 'FeatureCollection', features: [
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { sf16_bldgid: '201006.0110065' } },
    ] });
  } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, '/resource/ynuv-fyni.geojson');
  assert.match(requests[0].searchParams.get('$where'), /intersects\(shape[\s\S]*-122\.43291/i);
  assert.match(requests[0].searchParams.get('$where'), /sf16_bldgid in/i);
  const footprint = JSON.parse(text.match(/add \/geo\/lady-1--walls geo:extrude\nset footprint (.+)/)[1]);
  assert.equal(footprint.length, 5);
  assert.match(text, /# Data source:.*DataSF/);
  assert.doesNotMatch(text, /geo:tileSource/);
});

test('PS2 facade details and stoop stay in front of a projecting footprint', () => {
  const origin = [-122.4327, 37.7762];
  const projection = localProjection(origin);
  const angle = -81 * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const world = (x, z) => [c * x + s * z, -s * x + c * z];
  const parkDepth = ([x, z]) => s * x + c * z;
  const streetDepth = 13.3 + 0.8;
  const ring = [[-24, streetDepth], [-24, -4], [-18, -4], [-18, streetDepth], [-24, streetDepth]]
    .map(([x, z]) => projection.wgs84(world(x, z)));
  const render = features => alamoLayers['gen:painted-ladies'].render({
    dataset: { id: 'test', features }
  }, { origin }).meshes;
  const fallback = render([]);
  const meshes = render([{ geometry: { type: 'Polygon', coordinates: [ring] },
    properties: { sf16_bldgid: '201006.0110065' } }]);
  const geometry = (objects, name) => objects.find(mesh => mesh.name === `lady-1--${name}`).geometry;
  const front = (objects, name) => {
    const { positions } = geometry(objects, name);
    return Math.max(...positions.flatMap((x, i) => i % 3 === 0 ? [parkDepth([x, positions[i + 2]])] : []));
  };
  const wallFront = Math.max(...geometry(meshes, 'walls').footprint.map(parkDepth));
  assert.ok(Math.abs(wallFront - streetDepth) < 1e-5);
  const shift = front(meshes, 'door') - front(fallback, 'door');
  assert.ok(front(meshes, 'door') > wallFront);
  for (const name of ['glass', 'stairs']) {
    assert.ok(Math.abs(front(meshes, name) - front(fallback, name) - shift) < 1e-5);
  }
});

test('PS2 picnic characters have grounded seated and jogging silhouettes and a low-poly corgi', () => {
  const seated = buildCharacter({ pose: 'picnic-seat', accessory: 'none', baseY: 3 });
  const jog = buildCharacter({ pose: 'jog-stride', accessory: 'none', baseY: 3 });
  assert.equal(seated.stats.bounds.min[1], 3);
  assert.equal(jog.stats.bounds.min[1], 3);
  assert.ok(seated.stats.heightM < jog.stats.heightM * 0.8);
  const corgi = buildCorgi({ position: [1, 2, 3], yawDeg: 45 });
  assert.equal(Math.min(...corgi.map(mesh => mesh.boundsMeters.min[1])), 2);
  assert.ok(corgi.reduce((count, mesh) => count + mesh.geometry.indices.length / 3, 0) < 1800);
});
