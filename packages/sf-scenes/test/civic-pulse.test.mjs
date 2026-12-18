import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const bbox = [-122.413, 37.777, -122.393, 37.791];
const collection = features => Response.json({ type: 'FeatureCollection', features });
const point = (coordinates, properties) =>
  ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const project = (id, units, status, coordinates = [-122.402, 37.784]) =>
  point(coordinates, { row_id: `row-${id}`, proposed_units: units, current_status: status });

test('civic snapshots use one scoped GeoJSON query per feed with a stable sort and cap', async () => {
  for (const [key, dataset, field, limit, order] of [
    ['development-pipeline', '6jgi-cpb4', 'latlong', 80, 'proposed_units DESC,row_id'],
    ['311-cases', 'vw6y-z8j6', 'point_geom', 60, 'requested_datetime DESC,service_request_id DESC'],
  ]) {
    let requests = 0;
    const features = await loadDataSf(key, bbox, { fetchPage: async url => {
      requests++;
      assert.equal(url.pathname, `/resource/${dataset}.geojson`);
      assert.equal(url.searchParams.get('$order'), order);
      assert.equal(url.searchParams.get('$limit'), String(limit));
      assert.match(url.searchParams.get('$where'), new RegExp(`within_box\\(${field},37\\.791,-122\\.413,37\\.777,-122\\.393\\)`));
      if (key === 'development-pipeline') assert.match(url.searchParams.get('$where'), /proposed_units > 0/);
      return collection(Array.from({ length: limit + 1 }, () => point([-122.402, 37.784], {})));
    } });
    assert.equal(requests, 1);
    assert.equal(features.length, limit);
  }
});

test('civic-pulse builds terrain, real-footprint extrudes and two distinguishable civic layers', async () => {
  const name = 'civic-pulse';
  const entry = (await sceneEntries()).get(name);
  const coords = [[-122.4025, 37.7835], [-122.4015, 37.7835], [-122.4015, 37.7845],
    [-122.4025, 37.7845], [-122.4025, 37.7835]];
  const text = await buildScene(name, entry, {
    fetchTile: async () => new Response(terrariumTile(col => 31 + col / 4)),
    fetchPage: async url => {
      switch (url.pathname) {
        case '/resource/6jgi-cpb4.geojson':
          return collection([project('first', '100', 'Construction'), project('second', '25', 'PL Filed', [-122.400, 37.784]),
            project('invalid', null, 'PL Filed'), project('unlocated', 50, 'PL Filed', null)]);
        case '/resource/vw6y-z8j6.geojson':
          return collection([point([-122.402, 37.784], { service_request_id: '701' })]);
        case '/resource/ynuv-fyni.geojson':
          return collection([{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] },
            properties: { sf16_bldgid: 'synthetic', hgt_median_m: '80' } }]);
        case '/resource/3psu-pn9h.geojson':
          return collection([]);
        default:
          assert.fail(`Unexpected civic-pulse feed: ${url.pathname}`);
      }
    },
  });
  checkScene(name, text);
  assert.match(text, /add \/geo\/district-ground geo:heightfield/);
  function extrude(id, height) {
    const match = text.match(new RegExp(`add /geo/${id} geo:extrude\\nset footprint .+\\nset height ${height}\\nset base ([^\\n]+)`));
    assert.ok(match, `Expected ${id} extrude with height ${height}`);
    return Number(match[1]);
  }
  const roof = extrude('building-synthetic--facade', 80) + 80;
  assert.notEqual(roof, 80, 'Fixture should seat the building on a slope');
  assert.equal(extrude('pipeline--first', 64), roof);
  assert.equal(extrude('311--701', 20), roof);
  assert.ok(extrude('pipeline--second', 44) < roof);
  assert.match(text, /https:\/\/data.sf.gov\/d\/6jgi-cpb4/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/vw6y-z8j6/);
  assert.doesNotMatch(text, /pipeline--(?:invalid|unlocated)|geo:tileSource|world haze/);

  const unexpectedFetch = () => assert.fail('Offline scene must not fetch data');
  const offline = await buildScene(name, entry, { offline: true, fetchPage: unexpectedFetch, fetchTile: unexpectedFetch });
  assert.doesNotMatch(offline, /pipeline--|311--|geo:tileSource/);
});
