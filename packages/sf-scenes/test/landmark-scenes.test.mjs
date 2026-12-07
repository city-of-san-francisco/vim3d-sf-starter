import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const collection = features => Response.json({ type: 'FeatureCollection', features });
const tile = terrariumTile(() => 40);
const rectangle = (x, y, properties) => ({
  type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[
    [x - 0.0002, y - 0.0002], [x + 0.0002, y - 0.0002], [x + 0.0002, y + 0.0002],
    [x - 0.0002, y + 0.0002], [x - 0.0002, y - 0.0002],
  ]] },
});
const names = (scene, text) => checkScene(scene, text).objects.map(({ path }) => path.split('/').at(-1));
const urls = path => `/resource/${path}`;
const heights = (text, name) => {
  const node = text.split(`node /geo/${name} geo:mesh\n`)[1];
  assert.ok(node, name);
  return JSON.parse(node.split('\n')[0].slice('set positions '.length)).filter((_, i) => i % 3 === 1);
};

test('Pennsylvania scopes and falls back on transport queries and builds a static corridor and garden', async () => {
  const scene = 'caltrain-pennsylvania';
  const bbox = [-122.39565, 37.7634, -122.39195, 37.76682];
  const requested = new Set();
  const entry = (await sceneEntries()).get(scene);
  const options = {
    fetchTile: async () => new Response(tile),
    fetchPage: async url => {
      requested.add(url.pathname);
      if (url.pathname.endsWith('/interpreter')) {
        assert.ok(url.searchParams.get('data').includes('(37.7634,-122.39565,37.76682,-122.39195)'));
        return new Response(null, { status: 504 });
      }
      if (url.pathname === '/api/0.6/map.json') {
        assert.equal(url.searchParams.get('bbox'), bbox.join(','));
        return Response.json({ elements: [
          { id: 1, type: 'node', lon: -122.3937, lat: 37.767 },
          { id: 2, type: 'node', lon: -122.3934, lat: 37.7631 },
          { id: 3, type: 'node', lon: -122.3941, lat: 37.767 },
          { id: 4, type: 'node', lon: -122.3928, lat: 37.7631 },
          { id: 5, type: 'way', nodes: [1, 2], tags: { railway: 'rail', usage: 'main', name: 'Caltrain Peninsula Subdivision' } },
          { id: 6, type: 'way', nodes: [3, 4], tags: { highway: 'motorway', ref: 'I 280', bridge: 'yes' } },
          { id: 7, type: 'way', nodes: [3, 4], tags: { railway: 'rail', usage: 'main', name: 'Caltrain Peninsula Subdivision', tunnel: 'yes' } },
        ] });
      }
      const where = url.searchParams.get('$where');
      if (url.pathname === urls('tkzw-k3nq.json')) {
        assert.match(where, /longitude between -122\.39424 and -122\.39354/);
        return Response.json([{ longitude: '-122.3938', latitude: '37.7651', treeid: 'garden-test-tree' }]);
      }
      assert.match(where, /intersects\(\w+, 'POLYGON \(\(-122\.39565 37\.7634/);
      if (url.pathname === urls('3psu-pn9h.geojson')) {
        assert.match(where, /layer = 'STREETS'/);
        return collection([{
          type: 'Feature', properties: { cnn: 'test-crossing', streetname: 'Test Crossing' },
          geometry: { type: 'LineString', coordinates: [[-122.3943, 37.76518], [-122.3929, 37.76518]] },
        }]);
      }
      assert.equal(url.pathname, urls('ynuv-fyni.geojson'));
      return collection([rectangle(-122.3943, 37.7651, { sf16_bldgid: 'test-footprint', hgt_median_m: 11 })]);
    },
  };
  const text = await buildScene(scene, entry, options);
  assert.equal(requested.size, 5);
  const objects = names(scene, text);
  for (const name of ['track-5-1-rail-1', 'viaduct-6-1-deck', 'building-test-footprint--facade',
    'railroad-garden-bed-1', 'railroad-garden-path', 'railroad-garden-bench-seat', 'tree-garden-test-tree']) {
    assert.ok(objects.includes(name), name);
  }
  assert.ok(!objects.some(name => name.startsWith('track-7-')));
  assert.match(text, /world origin 37\.764782378 -122\.394108642 40\.000/);
  assert.doesNotMatch(text, /camera follow|rail-vehicle|train-car/i);

  const flat = await buildScene(scene, entry, { ...options, flat: true });
  checkScene(scene, flat);
  assert.match(flat, /^node \/geo\/building-test-footprint--facade geo:extrude\nset footprint [^\n]+\nset height 11$/m);
  const street = Math.max(...heights(flat, 'street-test-crossing--seg-1'));
  for (const name of ['track-5-1-rail-1', 'track-5-1-sleepers', 'railroad-garden-path', 'railroad-garden-bed-1']) {
    assert.ok(Math.min(...heights(flat, name)) > street, name);
  }
  assert.ok(Math.max(...heights(flat, 'track-5-1-ballast')) > street);
  const ground = Math.max(...heights(flat, 'district-ground'));
  assert.ok(street > ground);
  assert.ok(Math.min(...heights(flat, 'track-5-1-ballast')) <= ground);
});

test('Nob Hill finds landmarks without record IDs and emits only the architectural scene', async () => {
  const scene = 'nob-hill-grace-cathedral';
  const text = await buildScene(scene, (await sceneEntries()).get(scene), { flat: true, fetchPage: async url => {
    assert.match(url.searchParams.get('$where'), /intersects\(\w+, 'POLYGON \(\(-122\.41415 37\.79072/);
    if (url.pathname === urls('ynuv-fyni.geojson')) {
      return collection([
        rectangle(-122.41304, 37.79191, { sf16_bldgid: 'synthetic-cathedral', hgt_median_m: 31 }),
        rectangle(-122.41067, 37.79243, { sf16_bldgid: 'synthetic-hotel', hgt_median_m: 35 }),
      ]);
    }
    if (url.pathname === urls('gtr9-ntp6.geojson')) {
      return collection([rectangle(-122.41217, 37.79217, { objectid: 'synthetic-park', property_name: 'Collis P Huntington Park' })]);
    }
    assert.equal(url.pathname, urls('3psu-pn9h.geojson'));
    return collection([]);
  } });
  const objects = names(scene, text);
  for (const name of ['cathedral-east-facade', 'rose-window-lead-tracery', 'fairmont-main-footprint',
    'fairmont-scalloped-cresting', 'huntington-cross-path', 'tortoise-fountain-pool']) {
    assert.ok(objects.includes(name), name);
  }
  assert.equal(objects.filter(name => /^rose-panel-\d+$/.test(name)).length, 25);
  assert.doesNotMatch(text, /laser|cannon|panelOrder|emitter|beam/i);
  const park = Math.max(...heights(text, 'park-collis-p-huntington-park'));
  for (const name of ['huntington-cross-path', 'huntington-terrace-lawn-1', 'tortoise-fountain-pool']) {
    assert.ok(Math.min(...heights(text, name)) > park, name);
  }
});

test('both landmark scenes compile offline without requesting live sources', async () => {
  const entries = await sceneEntries();
  const noNetwork = () => assert.fail('unexpected live request in an offline scene');
  for (const scene of ['caltrain-pennsylvania', 'nob-hill-grace-cathedral']) {
    const text = await buildScene(scene, entries.get(scene), { offline: true, fetchPage: noNetwork, fetchTile: noNetwork });
    assert.ok(names(scene, text).includes('district-ground'));
    if (scene === 'caltrain-pennsylvania') {
      const ground = Math.max(...heights(text, 'district-ground'));
      const post = text.match(/^name railroad-garden-fence-post-1\nscale [^\n]+\nrotate [^\n]+\nposition \S+ (\S+)/m);
      assert.equal(Number(post?.[1]), ground);
      const leg = text.match(/^node \/geo\/railroad-garden-bench-leg-1 geo:extrude\nset footprint [^\n]+\nset base (\S+)/m);
      assert.equal(Number(leg?.[1]), ground);
    }
  }
});
