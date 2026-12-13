import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'corridor-health';
const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const collection = features => Response.json({ type: 'FeatureCollection', features });
const loc = [-122.4213, 37.759];
const inspection = {
  row_id: 'inspection', business_id: 'kitchen', inspection_id: 'visit', inspection_date: '2019-03-01',
  inspection_score: '85', risk_category: 'High Risk',
};
const business = {
  uniqueid: 'bakery', data_as_of: '2026-01-01', location_start_date: '2025-10-01', self_reported_naics_code: '722511',
};

test('both corridor feeds include bare Valencia addresses without matching longer street names', async () => {
  const entry = (await sceneEntries()).get(name);
  const feeds = new Map([
    ['/resource/pyih-qa8i.geojson', 'business_address'],
    ['/resource/g8m3-pdis.geojson', 'full_business_address'],
  ]);
  const seen = [];
  await buildScene(name, entry, { flat: true, fetchPage: async url => {
    const field = feeds.get(url.pathname);
    if (!field) return collection([]);
    seen.push(field);
    const where = url.searchParams.get('$where');
    const predicate = where.match(new RegExp(`\\((upper\\(${field}\\).+?)\\) AND within_box`))?.[1];
    assert.ok(predicate, 'The street alternatives must be grouped inside the bbox filter');
    const patterns = [...predicate.matchAll(new RegExp(`upper\\(${field}\\) like '([^']+)'`, 'g'))]
      .map(([, pattern]) => new RegExp(`^${pattern.replaceAll('%', '.*')}$`, 'i'));
    const matches = address => patterns.some(pattern => pattern.test(address));
    assert.ok(matches('647 Valencia'));
    assert.ok(matches('1128 Valencia St'));
    assert.ok(!matches('647 Valencian Way'));
    return collection([]);
  } });
  assert.deepEqual(seen.sort(), [...feeds.values()].sort());
});

test('corridor snapshots use the correct point columns, bounded query and checked response', async () => {
  const { config: { bbox } } = (await sceneEntries()).get(name);
  for (const [key, id, geo, limit] of [
    ['restaurant-inspections', 'pyih-qa8i', 'business_location', '2000'],
    ['registered-businesses', 'g8m3-pdis', 'location', '2500'],
  ]) {
    const where = 'test_filter';
    assert.deepEqual(await loadDataSf(key, bbox, { where, fetchPage: async url => {
      assert.equal(url.pathname, `/resource/${id}.geojson`);
      assert.equal(url.searchParams.get('$limit'), limit);
      assert.ok(url.searchParams.get('$select').startsWith(`${geo},`));
      assert.ok(url.searchParams.get('$where').includes(`(test_filter) AND within_box(${geo},37.7656,-122.4234,37.7524,-122.4192)`));
      return collection([]);
    } }), []);
    await assert.rejects(loadDataSf(key, bbox, { fetchPage: async () => new Response(null, { status: 503 }) }), /HTTP 503/);
  }
});

test('corridor graph renders crowns and risk halos at the enclosing roof, alongside sector stacks', async () => {
  const entry = (await sceneEntries()).get(name);
  const roof = [[-122.42155, 37.7588], [-122.42105, 37.7588], [-122.42105, 37.7592],
    [-122.42155, 37.7592], [-122.42155, 37.7588]];
  const text = await buildScene(name, entry, {
    fetchTile: async () => new Response(terrariumTile(col => 31 + col / 4)),
    fetchPage: async url => {
      switch (url.pathname) {
        case '/resource/pyih-qa8i.geojson':
          return collection([point(loc, inspection), point(null, { ...inspection, business_id: 'unlocated' })]);
        case '/resource/g8m3-pdis.geojson':
          return collection([point(loc, business)]);
        case '/resource/ynuv-fyni.geojson':
          return collection([{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [roof] },
            properties: { sf16_bldgid: 'fixture', hgt_median_m: '24' } }]);
        case '/resource/3psu-pn9h.geojson':
          return collection([]);
        default:
          assert.fail(`Unexpected feed: ${url.pathname}`);
      }
    },
  });
  checkScene(name, text);
  const base = id => Number(text.match(new RegExp(`node /geo/${id} geo:extrude\\n(?:set (?!base ).+\\n)*set base ([^\\n]+)`))?.[1]);
  const roofTop = base('building-fixture--facade') + 24;
  assert.ok(Math.abs(base('historical-inspection--kitchen') - roofTop - 0.15) < 1e-5);
  assert.ok(Math.abs(base('historical-inspection--kitchen--crown') - roofTop - 38.1) < 1e-5);
  const ring = text.match(/node \/geo\/historical-inspection--kitchen--high-risk-ring geo:mesh\nset positions (.+)/);
  assert.ok(ring);
  assert.ok(Math.abs(JSON.parse(ring[1])[1] - roofTop - 34.1) < 1e-5);
  assert.match(text, /business-vitality-\w+-\d+--food/);
  assert.match(text, /node \/geo\/district-ground geo:heightfield/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/pyih-qa8i/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/g8m3-pdis/);
  assert.doesNotMatch(text, /unlocated|source:tiles|historical-inspection--sample/);
});

test('empty live feeds stay empty and both offline cameras build from fictional records without fetching', async () => {
  const entries = await sceneEntries();
  const empty = await buildScene(name, entries.get(name), { flat: true, fetchPage: async () => collection([]) });
  assert.doesNotMatch(empty, /historical-inspection--|business-vitality-\w+-\d+--/);
  for (const [variant, camera] of [[name, 'Valencia-Aerial'], [`${name}-corridor`, 'Valencia-Corridor']]) {
    const noFetch = () => assert.fail('Offline scene must not fetch');
    const text = await buildScene(variant, entries.get(variant), { offline: true, fetchPage: noFetch, fetchTile: noFetch });
    checkScene(variant, text);
    assert.match(text, new RegExp(`view camera ${camera}`));
    assert.match(text, /historical-inspection--sample-3--high-risk-ring/);
    assert.match(text, /business-vitality-\w+-\d+--food/);
  }
});
