import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'street-tree-canopy';
const collection = features => Response.json({ type: 'FeatureCollection', features });
const tree = (treeid, longitude, species) => ({ treeid, longitude, latitude: 37.777, species, mapdbh: '20' });
const polygon = (coordinates, properties) => ({ type: 'Feature', geometry: {
  type: 'Polygon', coordinates: [coordinates],
}, properties });
const bounds = [-122.437, 37.773, -122.426, 37.781];

test('street inventory requests bounded scalar points, excludes stumps and empty sites, and honors its cap', async () => {
  let requests = 0;
  const result = await loadDataSf('canopy-inventory', bounds, { maxFeatures: 2, fetchPage: async url => {
    requests++;
    assert.equal(url.pathname, '/resource/tkzw-k3nq.json');
    assert.equal(url.searchParams.get('$select'), 'longitude,latitude,treeid,species,mapdbh,plotsize');
    assert.equal(url.searchParams.get('$where'),
      "(planttype = 'Tree' AND (species IS NULL OR (upper(species) NOT LIKE 'STUMP%'"
      + " AND upper(species) NOT LIKE 'PLANTING SITE%' AND upper(species) NOT LIKE 'POTENTIAL SITE%'"
      + " AND upper(species) NOT LIKE 'VACANT%'))) AND longitude between -122.437 and -122.426"
      + " AND latitude between 37.773 and 37.781");
    assert.equal(url.searchParams.get('$order'), 'treeid,:id');
    assert.equal(url.searchParams.get('$limit'), '2');
    return Response.json([tree('1', -122.432, 'Ficus retusa'), tree('2', -122.431, 'Prunus serrulata'),
      tree('3', -122.430, 'Pittosporum undulatum')]);
  } });
  assert.equal(requests, 1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0].geometry, { type: 'Point', coordinates: [-122.432, 37.777] });
});

test('street-tree-canopy seats two family batches on terrain and draws live neighborhood guides', async () => {
  const entry = (await sceneEntries()).get(name);
  const text = await buildScene(name, entry, {
    fetchTile: async () => new Response(terrariumTile(col => 31 + col / 4)),
    fetchPage: async url => {
      switch (url.pathname) {
        case '/resource/tkzw-k3nq.json':
          assert.equal(url.searchParams.get('$limit'), '1000');
          return Response.json([tree('1', -122.433, 'Ficus retusa'), tree('2', -122.431, 'Prunus serrulata'),
            tree('3', -122.2, 'Phoenix canariensis')]);
        case '/resource/gfpk-269f.geojson':
          assert.equal(url.searchParams.get('$where'),
            "intersects(the_geom, 'POLYGON ((-122.437 37.773,-122.426 37.773,-122.426 37.781,-122.437 37.781,-122.437 37.773))')");
          assert.equal(url.searchParams.get('$limit'), '16');
          return collection([polygon([[-122.438, 37.775], [-122.431, 37.775], [-122.431, 37.779],
            [-122.438, 37.779], [-122.438, 37.775]], { name: 'Alamo Square', source_id: 'a' })]);
        case '/resource/ynuv-fyni.geojson':
          return collection([polygon([[-122.432, 37.777], [-122.4318, 37.777], [-122.4318, 37.7772],
            [-122.432, 37.7772], [-122.432, 37.777]], { sf16_bldgid: 'synthetic', hgt_median_m: '12' })]);
        case '/resource/3psu-pn9h.geojson':
        case '/resource/gtr9-ntp6.geojson':
          return collection([]);
        default: assert.fail(`Unexpected canopy feed: ${url.pathname}`);
      }
    },
  });
  checkScene(name, text);
  assert.match(text, /node \/geo\/district-ground geo:heightfield/);
  assert.match(text, /node \/geo\/building-synthetic--facade geo:extrude/);
  assert.match(text, /node \/geo\/neighborhood-borders geo:mesh/);
  assert.match(text, /node \/geo\/label-alamo-square geo:mesh/);
  assert.match(text, /name Canopy-Close/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/gfpk-269f/);
  assert.doesNotMatch(text, /crown-palm|source:tiles/);
  for (const family of ['fig', 'rose']) assert.match(text, new RegExp(`node /geo/crown-${family} geo:mesh`));
  const trunk = JSON.parse(text.match(/node \/geo\/trunks geo:mesh\nset positions (.+)/)[1]);
  assert.notEqual(trunk[1], trunk[31], 'The same slope seats the two tree trunks at different grades');

  const unexpectedFetch = () => assert.fail('Offline scene must not fetch data');
  const offline = await buildScene(name, entry, { offline: true, fetchPage: unexpectedFetch, fetchTile: unexpectedFetch });
  assert.doesNotMatch(offline, /crown-|neighborhood-borders|source:tiles/);
});
