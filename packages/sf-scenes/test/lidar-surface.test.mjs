import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { lidarSurface } from '../src/lidar-surface.mjs';
import { loadEpt } from '../src/remote/ept.mjs';
import { naipItem } from '../src/remote/naip.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const origin = [-122.4194, 37.7793];
const bbox = [-122.4196, 37.7791, -122.4192, 37.7795];

// A 20 m tall block on flat ground, with returns every metre and a noise return high above it.
function syntheticPoints(center = origin, heightM = 20) {
  const lon = [], lat = [], z = [], classification = [];
  for (let x = -20; x <= 20; x += 0.5) {
    for (let y = -24; y <= 24; y += 0.5) {
      const roof = Math.abs(x) < 8 && Math.abs(y) < 8;
      lon.push(center[0] + x / 88000);
      lat.push(center[1] + y / 111000);
      z.push(roof ? 5 + heightM : 5);
      classification.push(roof ? 6 : 2);
    }
  }
  lon.push(center[0]); lat.push(center[1]); z.push(400); classification.push(7);
  return { count: lon.length, lon, lat, z, classification };
}

test('LiDAR surface decimates roofs above grade, drapes imagery and splits off walls', () => {
  const imagery = { id: 'synthetic', bounds: [-20, -25, 20, 25], png: Buffer.from('png') };
  const meshes = lidarSurface(syntheticPoints(), imagery, { name: 'block', bbox, origin, gridSize: 65, assetPath: 'imagery/block.png' });
  const [drape, walls] = meshes;
  assert.deepEqual(meshes.map(mesh => mesh.name), ['block--drape', 'block--walls']);
  assert.equal(drape.imagery.path, 'imagery/block.png');
  assert.equal(walls.imagery, undefined);
  const heights = drape.geometry.positions.filter((_, i) => i % 3 === 1);
  assert.ok(Math.max(...heights) > 19 && Math.max(...heights) < 21, 'roof height above grade, noise dropped');
  assert.ok(Math.min(...heights) < 0.5, 'ground stays at grade');
  assert.ok(drape.geometry.uvs.every(uv => uv >= 0 && uv <= 1));
  assert.ok(drape.geometry.indices.length / 3 < 64 * 64 * 2 / 4, 'flat regions are decimated');
  assert.ok(walls.geometry.indices.length > 0);
  const xs = meshes.flatMap(mesh => mesh.geometry.positions.filter((_, i) => i % 3 === 0));
  assert.ok(Math.max(...xs) - Math.min(...xs) < 35.5, 'no triangle reaches past the narrower crop edge');
});

test('NAIP search picks the newest item that covers the whole bbox', async () => {
  const urls = [];
  const item = await naipItem(bbox, { fetch: async url => {
    urls.push(new URL(url));
    return Response.json({ features: [
      { id: 'partial', bbox: [-122.4195, 37.7790, -122.41, 37.79] },
      { id: 'cover', bbox: [-122.43, 37.77, -122.41, 37.79] },
    ] });
  } });
  assert.equal(item.id, 'cover');
  assert.equal(urls[0].searchParams.get('collections'), 'naip');
  assert.equal(urls[0].searchParams.get('bbox'), bbox.join(','));
});

test('EPT loader reads only hierarchy nodes and points inside the bbox', async () => {
  const half = 20037508;
  const requests = [];
  const points = await loadEpt('https://example.test/ept.json', bbox, { fetch: async url => {
    requests.push(String(url));
    if (String(url).endsWith('ept.json')) return Response.json({ bounds: [-half, -half, -100, half, half, 100], dataType: 'laszip', span: 128,
      srs: { horizontal: '3857' } });
    return Response.json({});
  } });
  assert.equal(points.count, 0);
  assert.deepEqual(requests, ['https://example.test/ept.json', 'https://example.test/ept-hierarchy/0-0-0-0.json']);
});

const [w, s, e, n] = [-122.419822, 37.778654, -122.418631, 37.779899];
const cityHall = {
  type: 'Feature', properties: { sf16_bldgid: 'synthetic-city-hall', hgt_median_m: 26.41 },
  geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
};

test('Civic Center NAIP variant replaces City Hall only when the public layers load', async () => {
  const entries = await sceneEntries();
  assert.ok(entries.has('civic-center-naip'));
  const objects = text => checkScene('civic-center-naip', text).objects.map(({ path }) => path.replace('/obj/', ''));
  const offline = objects(await buildScene('civic-center-naip', entries.get('civic-center-naip'), { flat: true, offline: true }));
  const baseline = objects(await buildScene('civic-center', entries.get('civic-center'), { flat: true, offline: true }));
  assert.deepEqual(offline, baseline, 'without remote data the variant is the default scene');

  const png = new PNG({ width: 2, height: 2 });
  const remote = {
    naipSource: { title: 'NAIP', publisher: 'USDA', license: 'Public domain', datasetUrl: 'https://example.test/naip' },
    naip: async () => ({ id: 'naip-test', href: 'https://example.test/naip.tif', bounds: [-240, -130, -60, 80],
      png: PNG.sync.write(png) }),
    ept: async () => syntheticPoints([-122.419375, 37.779267], 60),
  };
  const live = {
    style: 'ps2', remote,
    fetchPage: async url => {
      const { pathname } = new URL(url);
      if (!pathname.endsWith('.geojson')) return Response.json([]);
      return Response.json({ type: 'FeatureCollection', features: pathname.endsWith('ynuv-fyni.geojson') ? [cityHall] : [] });
    },
    fetchTile: async () => new Response(terrariumTile(() => 15)),
  };
  const assets = new Map();
  const text = await buildScene('civic-center-naip', entries.get('civic-center-naip'), { ...live, assets });
  const names = objects(text);
  const defaults = objects(await buildScene('civic-center', entries.get('civic-center'), live));
  assert.ok(names.includes('city-hall-lidar--drape') && names.includes('city-hall-lidar--walls'));
  assert.ok(defaults.includes('city-hall--dome'), 'default keeps the procedural City Hall');
  assert.ok(!names.includes('city-hall--dome'), 'the LiDAR surface replaces the procedural City Hall');
  assert.ok(!defaults.some(name => name.startsWith('city-hall-lidar')));
  assert.match(text, /texture \.\/imagery\/city-hall-lidar-naip-test\.png/);
  assert.match(text, /# Data source: .*CA_SanFrancisco_1_B23/);
  assert.deepEqual([...assets.keys()], ['imagery/city-hall-lidar-naip-test.png']);
});

test('Civic Center NAIP variant stops streaming the City Hall landmark it replaces', async () => {
  const entries = await sceneEntries();
  const remote = {
    naipSource: { title: 'NAIP', publisher: 'USDA', license: 'Public domain', datasetUrl: 'https://example.test/naip' },
    naip: async () => ({ id: 'naip-test', href: 'https://example.test/naip.tif', bounds: [-240, -130, -60, 80],
      png: PNG.sync.write(new PNG({ width: 2, height: 2 })) }),
    ept: async () => syntheticPoints([-122.419375, 37.779267], 60),
  };
  const fetchTile = async () => new Response(terrariumTile(() => 15));
  const streamed = async name => buildScene(name, entries.get(name), { fetchTile, remote });
  assert.match(await streamed('civic-center'), /"landmark-city-hall"/);
  const text = await streamed('civic-center-naip');
  assert.doesNotMatch(text, /"landmark-city-hall"/);
  assert.match(text, /\/obj\/city-hall-lidar--drape|name city-hall-lidar--drape/);
});
