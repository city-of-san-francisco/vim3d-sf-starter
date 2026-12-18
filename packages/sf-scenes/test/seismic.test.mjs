import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mapFrame } from '../src/map-graph.mjs';
import { checkScene, buildScene, sceneEntries } from '../src/scene.mjs';
import { parkTopM, roadTopM } from '../src/surface.mjs';
import { placeTerrainLayers } from '../src/terrain-preview.mjs';
import { loadSeismicData } from '../src/seismic/data.mjs';
import { buildLiquefactionMeshes, groupRetrofits } from '../src/seismic/layers.mjs';
import { seismicSceneName } from '../src/seismic/scene.mjs';
import { prepareSeismicView } from '../src/seismic/view.mjs';

const origin = [-122.44, 37.80];
const bbox = [-122.441, 37.799, -122.439, 37.801];
const building = mblr => ({ properties: { mblr } });
const story = (parcel_number, status) => ({ properties: { parcel_number, status } });

test('the named viewer recipe uses a disposable scene without replacing saved builds', async t => {
  const saved = `dist/${seismicSceneName}.c3d`;
  assert.equal(await prepareSeismicView(saved, () => assert.fail('Regenerated a saved build')), undefined);
  const text = 'add box\n';
  const view = await prepareSeismicView(seismicSceneName, () => text);
  t.after(view.cleanup);
  assert.notEqual(view.path, saved);
  assert.equal(await readFile(view.path, 'utf8'), text);
  view.cleanup();
  await assert.rejects(readFile(view.path, 'utf8'), { code: 'ENOENT' });
});

test('seismic sources request bounded geometry and only the needed DataSF fields', async () => {
  const requests = new Map();
  await loadSeismicData(bbox, { fetchPage(url) {
    url = new URL(url);
    requests.set(url.pathname, url.searchParams);
    return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }));
  } });
  const geology = requests.get('/zr3KAIbsRSUyARHG/arcgis/rest/services/CGS_Liquefaction_Zones/FeatureServer/0/query');
  assert.equal(geology.get('geometry'), bbox.join(','));
  assert.equal(geology.get('outSR'), '4326');
  assert.equal(geology.get('resultRecordCount'), '100');
  const softStory = requests.get('/resource/beah-shgi.geojson');
  assert.match(softStory.get('$where'), /intersects\(point,/);
  assert.equal(softStory.get('$select'), 'point,parcel_number,status,:id as source_id');
  const footprints = requests.get('/resource/ynuv-fyni.geojson');
  assert.match(footprints.get('$where'), /intersects\(shape,/);
  assert.match(footprints.get('$select'), /,mblr$/);
});

test('retrofit colors use parcel IDs, preserve leading zeros and do not mark conflicting records complete', () => {
  const [a, b, c, d, e] = ['SF0101001A', 'SF0101002', 'SF0101003', 'SF0101004', 'SF101001A'].map(building);
  const records = [
    story('0101001a', 'work Complete, CFC Issued'), story('0101002', 'Non-Compliant'),
    story('0101002', 'Work Complete, CFC Issued'), story('0101003', 'Newly Added'),
    story('0101004', null), story(null, 'Non-Compliant'),
  ];
  assert.deepEqual(groupRetrofits([a, b, c, d, e], records), {
    complete: [a], noncompliant: [b], added: [c], other: [d], context: [e],
  });
});

test('liquefaction geometry is clipped, preserves holes, and is draped against the interpolated terrain', () => {
  const frame = { origin, ...mapFrame({ origin, bbox }) };
  const [w, s, e, n] = frame.bounds;
  const ring = [[-122.442, 37.798], [-122.438, 37.798], [-122.438, 37.802], [-122.442, 37.802], [-122.442, 37.798]];
  const hole = [[-122.4404, 37.7996], [-122.4404, 37.8004], [-122.4396, 37.8004], [-122.4396, 37.7996], [-122.4404, 37.7996]];
  const meshes = buildLiquefactionMeshes([{
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring, hole] }, properties: { OBJECTID: 23 },
  }], frame);
  assert.equal(meshes.length, 1);
  assert.ok(meshes[0].geometry.positions.filter((_, i) => i % 3 === 1)
    .every(y => y > parkTopM && y > roadTopM), 'flat zone must be visible over parks and roads');
  const grid = { columns: 3, rows: 3, origin: [w, -n], spacing: [(e - w) / 2, (n - s) / 2],
    heights: [4, 8, 9, 10, 20, 40, 55, 74, 86] };
  const { layers, ground } = placeTerrainLayers({ grid, datumM: 0 }, [{ meshes }]);
  const [{ geometry: { positions, indices } }] = layers[0].meshes;
  assert.ok(indices.length > 0);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3);
    assert.ok(x >= w - 1e-6 && x <= e + 1e-6 && z >= -n - 1e-6 && z <= -s + 1e-6);
    assert.ok(Math.abs(y - ground.sampleHeight(x, z) - 0.32) < 1e-7);
    assert.ok(Math.abs(x) > 30 || Math.abs(z) > 39);
  }
});

test('seismic scene is registered and builds a valid offline schematic with no network access', async () => {
  const entry = (await sceneEntries()).get(seismicSceneName);
  const unexpected = () => assert.fail('Offline scene attempted to fetch data');
  const text = await buildScene(seismicSceneName, entry, { offline: true, fetchTile: unexpected, fetchPage: unexpected });
  assert.match(text, /Offline schematic: no live data/);
  assert.match(text, /view camera Marina-Overview/);
  assert.ok(checkScene(seismicSceneName, text));
});

test('seismic scene composes roads, hazard fill and status-colored footprint extrusions', async () => {
  const polygon = { type: 'Polygon', coordinates: [[[-122.441, 37.799], [-122.439, 37.799],
    [-122.439, 37.801], [-122.441, 37.801], [-122.441, 37.799]]] };
  const feature = (geometry, properties) => ({ type: 'Feature', geometry, properties });
  const fixtures = {
    query: [feature(polygon, { OBJECTID: 12 })],
    'beah-shgi.geojson': [feature({ type: 'Point', coordinates: origin },
      { source_id: 'row-1', parcel_number: '0521001', status: 'Non-Compliant' })],
    'ynuv-fyni.geojson': [feature(polygon, { sf16_bldgid: '11.22', mblr: 'SF0521001', hgt_median_m: 7 })],
    '3psu-pn9h.geojson': [feature({ type: 'LineString', coordinates: [[-122.441, 37.798], [-122.439, 37.798]] },
      { cnn: 111, streetname: 'Test Street' })],
    'gtr9-ntp6.geojson': [],
  };
  const entry = (await sceneEntries()).get(seismicSceneName);
  const text = await buildScene(seismicSceneName, entry, { flat: true, fetchPage(url) {
    const features = fixtures[new URL(url).pathname.split('/').at(-1)];
    assert.ok(features);
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }));
  } });
  assert.match(text, /add \/geo\/liquefaction-12-1 geo:mesh/);
  assert.match(text, /add \/geo\/bldg-noncompliant.* geo:extrude/);
  assert.match(text, /add \/geo\/street-.* geo:mesh/);
  assert.ok(checkScene(seismicSceneName, text));
});
