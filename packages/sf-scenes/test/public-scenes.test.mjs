import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { createDemLoader, terrariumUrl } from '../src/dem.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const bbox = [-122.434, 37.777, -122.433, 37.778];
const polygon = {
  type: 'Polygon',
  coordinates: [[[-122.4337, 37.7772], [-122.4336, 37.7772], [-122.4336, 37.7773],
    [-122.4337, 37.7773], [-122.4337, 37.7772]]],
};
const collection = features => Response.json({ type: 'FeatureCollection', features });

test('DataSF geometry binds a bbox with stable order and normalizes feature IDs', async () => {
  const feature = { type: 'Feature', geometry: polygon, properties: { sf16_bldgid: 'synthetic', hgt_median_m: 12 } };
  const features = await loadDataSf('building-footprints', bbox, { fetchPage: async url => {
    assert.equal(url.hostname, 'data.sf.gov');
    assert.equal(url.pathname, '/resource/ynuv-fyni.geojson');
    assert.match(url.searchParams.get('$where'), /intersects\(shape, 'POLYGON \(\(-122\.434 37\.777/);
    assert.equal(url.searchParams.get('$order'), 'sf16_bldgid, :id');
    return collection([feature]);
  } });
  assert.deepEqual(features, [{ ...feature, id: 'synthetic' }]);
});

test('tree rows use longitude-first coordinates and numeric range filters', async () => {
  const properties = { longitude: '-122.4336', latitude: '37.7773', treeid: 'tree', species: 'example' };
  const [tree] = await loadDataSf('street-trees', bbox, { fetchPage: async url => {
    assert.equal(url.pathname, '/resource/tkzw-k3nq.json');
    assert.match(url.searchParams.get('$where'), /longitude between -122\.434 and -122\.433/);
    return Response.json([properties]);
  } });
  assert.deepEqual(tree.geometry, { type: 'Point', coordinates: [-122.4336, 37.7773] });
});

test('terrain fetch delegates to upstream and uses origin-relative metres', async () => {
  const tile = terrariumTile(() => 31);
  const dem = await createDemLoader(async url => {
    assert.ok(String(url).startsWith(terrariumUrl.split('{z}')[0]));
    return new Response(tile);
  })({ bbox, origin: [-122.4335, 37.7775], zoom: 14, spacingM: 25 });
  assert.equal(dem.datumM, 31);
  assert.ok(dem.grid.heights.length > 4);
  assert.ok(dem.grid.heights.every(height => height === 0));
});

test('Alamo Square generates building geometry from a runtime-only feature', async () => {
  const entries = await sceneEntries();
  const empty = new Set(['/resource/acdm-wktn.geojson', '/resource/3psu-pn9h.geojson', '/resource/gtr9-ntp6.geojson']);
  const text = await buildScene('alamo-square', entries.get('alamo-square'), { flat: true, fetchPage: async url => {
    if (empty.has(url.pathname)) return collection([]);
    if (url.pathname === '/resource/tkzw-k3nq.json') return Response.json([]);
    assert.equal(url.pathname, '/resource/ynuv-fyni.geojson');
    return collection([{ type: 'Feature', geometry: polygon, properties: { sf16_bldgid: 'synthetic', hgt_median_m: 12 } }]);
  } });
  const frame = checkScene('alamo-square', text);
  assert.ok(frame.objects.some(({ path }) => path.includes('synthetic')));
});

test('neighborhoods compile fills and outlines from a runtime-only feature', async () => {
  const entries = await sceneEntries();
  const text = await buildScene('sf-neighborhoods', entries.get('sf-neighborhoods'), { flat: true, fetchPage: async () =>
    collection([{ type: 'Feature', geometry: polygon, properties: { nhood: 'Synthetic neighborhood' } }]),
  });
  const frame = checkScene('sf-neighborhoods', text);
  assert.ok(frame.objects.some(({ path }) => path.includes('neighborhood-fill')));
  assert.ok(frame.objects.some(({ path }) => path.includes('neighborhood-outline')));
});
