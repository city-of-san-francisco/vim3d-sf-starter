import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene } from '@constructive-3d/core';
import { FEET_TO_METRES, HEADROOM_CLASSES } from '@sf-starter/zoning';
import { localProjection } from '../src/geometry.mjs';
import { executeDistrict } from '../src/map-graph.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { sourceRequest } from '../src/sources.mjs';
import { groundTopM } from '../src/surface.mjs';
import { placeTerrainLayers } from '../src/terrain-preview.mjs';
import registrations, { districtTileType } from '../src/tile-builders.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import { buildHeightEnvelopes, buildZoningDistricts, classifyHeadroom, sceneRings } from '../src/zoning/nodes.mjs';
import materials from '../materials/catalog.json' with { type: 'json' };
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'downtown-zoning';
const origin = [-122.4058, 37.7832];
const bbox = [-122.4235, 37.7705, -122.388, 37.796];
const projection = localProjection(origin);
const frame = (() => {
  const [w, s, e, n] = bbox;
  const corners = [[w, s], [e, n]].map(projection.eastNorth);
  return { origin, projection, sceneBox: [corners[0][0], -corners[1][1], corners[1][0], -corners[0][1]] };
})();
const square = (lon, lat, size) => ({ type: 'Polygon', coordinates: [[
  [lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat],
]] });
const feature = (geometry, properties, id) => ({ type: 'Feature', id, geometry, properties: { source_id: id, ...properties } });
const zoning = { id: 'zoning-districts', source: { id: 'source_id' }, features: [
  feature(square(-122.401, 37.785, 0.002), { zoning_sim: 'C-3-O', gen: 'Commercial' }, 'row-a'),
  feature(square(-122.410, 37.780, 0.002), { zoning_sim: 'RH-2', gen: 'Residential' }, 'row-b'),
] };
const limits = { id: 'height-bulk-districts', source: { id: 'source_id' }, features: [
  feature(square(-122.401, 37.785, 0.002), { height: '450-S', gen_hght: '450' }, 'row-tall'),
  feature(square(-122.410, 37.780, 0.002), { height: '40-X', gen_hght: '40' }, 'row-low'),
  feature(square(-122.405, 37.780, 0.002), { height: 'OS', gen_hght: '9999' }, 'row-open'),
] };
const building = (lon, lat, height, id) => feature(square(lon, lat, 0.0002), { hgt_median_m: height, sf16_bldgid: id }, id);
const buildings = { id: 'building-footprints', source: { id: 'sf16_bldgid', height: 'hgt_median_m' }, features: [
  building(-122.4005, 37.7855, 60, 'tower'),
  building(-122.4095, 37.7805, 6, 'cottage'),
  building(-122.4090, 37.7810, 12.5, 'flats'),
  building(-122.4085, 37.7815, 20, 'overbuilt'),
  building(-122.4045, 37.7805, 10, 'park-house'),
] };

test('zoning fills take an LBCS shade per district and drape just under the streets', () => {
  const meshes = buildZoningDistricts(zoning, frame);
  assert.deepEqual(meshes.map(({ name }) => name), ['zoning-c-3-o-row-a', 'zoning-rh-2-row-b']);
  const [commercial, residential] = meshes;
  assert.equal(commercial.terrainOffset, 0.6);
  assert.match(commercial.color, /^#[0-9a-f]{6}$/);
  assert.notEqual(commercial.color, residential.color);
  assert.ok(commercial.geometry.positions.every((value, i) => i % 3 !== 1 || value === 0.6));
});

test('height envelopes rise to the mapped limit in metres and skip open space', () => {
  const meshes = buildHeightEnvelopes(limits, frame);
  assert.deepEqual(meshes.map(({ name }) => name), [
    'height-limit-450-s-row-tall--cap', 'height-limit-450-s-row-tall--walls',
    'height-limit-40-x-row-low--cap', 'height-limit-40-x-row-low--walls',
  ]);
  const [cap, walls] = meshes;
  assert.ok(cap.geometry.positions.every((value, i) => i % 3 !== 1
    || Math.abs(value - (groundTopM + 450 * FEET_TO_METRES)) < 1e-9));
  assert.equal(Math.max(...walls.geometry.positions.filter((_, i) => i % 3 === 1)), groundTopM + 450 * FEET_TO_METRES);
  assert.ok(cap.opacity > walls.opacity && walls.opacity < 1);
  assert.deepEqual(cap.heightLimit, { label: '450-S', heightFt: 450, bulk: 'S' });
});

test('districts larger than the scene are clipped to its bounds', () => {
  const [[outer]] = sceneRings(feature(square(-122.5, 37.7, 0.2), {}, 'big'), frame);
  const [minX, minZ, maxX, maxZ] = frame.sceneBox;
  assert.ok(outer.every(([x, z]) => x >= minX - 1e-6 && x <= maxX + 1e-6 && z >= minZ - 1e-6 && z <= maxZ + 1e-6));
});

test('envelopes follow the terrain: the cap sits the limit above the ground under it', () => {
  const slope = { columns: 3, rows: 3, origin: [-4000, -4000], spacing: [4000, 4000],
    heights: [0, 20, 40, 0, 20, 40, 0, 20, 40] };
  const [layer] = placeTerrainLayers({ grid: slope, datumM: 0 }, [{ meshes: buildHeightEnvelopes(limits, frame) }]).layers;
  const cap = layer.meshes.find(({ name }) => name === 'height-limit-40-x-row-low--cap');
  const walls = layer.meshes.find(({ name }) => name === 'height-limit-40-x-row-low--walls');
  assert.ok(cap.geometry.indices.length && walls.geometry.indices.length);
  const ground = x => 20 + 20 * x / 4000;
  for (let i = 0; i < cap.geometry.positions.length; i += 3) {
    const [x, y] = cap.geometry.positions.slice(i, i + 2);
    assert.ok(Math.abs(y - ground(x) - 40 * FEET_TO_METRES) < 0.5, `cap vertex at ${x} is ${y}`);
  }
  const wallHeights = walls.geometry.positions.filter((_, i) => i % 3 === 1);
  assert.ok(Math.min(...wallHeights) < Math.min(...cap.geometry.positions.filter((_, i) => i % 3 === 1)));
});

test('roof headroom compares each LiDAR roof with the district under its centroid', () => {
  const groups = classifyHeadroom(buildings, limits);
  const ids = kind => groups[kind].map(({ id }) => id);
  assert.deepEqual(ids('headroom'), ['tower', 'cottage']);
  assert.deepEqual(ids('near-limit'), ['flats']);
  assert.deepEqual(ids('above-limit'), ['overbuilt']);
  assert.deepEqual(ids('no-limit'), ['park-house']);
});

test('the headroom layer colours footprints by class through the shared building builder', async () => {
  const entries = await sceneEntries();
  const { graph } = entries.get(name);
  const tileFeatures = { 'building-footprints': buildings.features, 'height-bulk-districts': limits.features,
    'zoning-districts': zoning.features };
  const { scenes } = await executeDistrict(graph, materials, { target: 'scene-headroom', offline: true, tileFeatures });
  const meshes = scenes.get('scene-headroom').flatMap(layer => layer.meshes);
  const facade = id => meshes.find(({ name }) => name.endsWith(`-${id}--facade`));
  assert.equal(facade('overbuilt').name, 'headroom-above-limit-overbuilt--facade');
  assert.equal(facade('overbuilt').color, HEADROOM_CLASSES['above-limit'].color);
  assert.equal(facade('flats').color, HEADROOM_CLASSES['near-limit'].color);
  assert.equal(facade('cottage').color, HEADROOM_CLASSES.headroom.color);
  assert.equal(facade('park-house').color, HEADROOM_CLASSES['no-limit'].color);
});

test('downtown zoning scenes stream zoning, height limits, footprints and streets over terrain', async () => {
  const entries = await sceneEntries();
  const fetchTile = async () => new Response(terrariumTile(() => 12));
  for (const [variant, layers] of [
    ['downtown-zoning', ['3i4a-hu95', 'h9wh-cg3m']], ['downtown-zoning-limits', ['h9wh-cg3m']],
    ['downtown-zoning-districts', ['3i4a-hu95']], ['downtown-zoning-headroom', ['h9wh-cg3m']],
    ['downtown-zoning-transbay', ['3i4a-hu95', 'h9wh-cg3m']], ['downtown-zoning-hub', ['3i4a-hu95', 'h9wh-cg3m']],
  ]) {
    const text = await buildScene(variant, entries.get(variant), { fetchTile });
    checkScene(variant, text);
    const compiled = compileScene({ path: `${variant}.c3d`, text }, { contexts: tileBuilders.contexts() });
    assert.equal(compiled.diagnostics, undefined);
    const bindings = tileBuilders.bindings(compiled.value);
    const datasets = [...new Set(bindings.map(({ config }) => new URL(config.url).pathname))].sort();
    assert.ok(datasets.includes('/resource/3psu-pn9h.geojson'), `${variant}: streets`);
    assert.ok(datasets.includes('/resource/ynuv-fyni.geojson'), `${variant}: footprints`);
    for (const dataset of layers) assert.ok(text.includes(`/resource/${dataset}.geojson`), `${variant}: ${dataset}`);
  }
  const text = await buildScene(name, entries.get(name), { fetchTile });
  assert.ok(text.includes('San Francisco Planning (DataSF) (Public Domain U.S. Government)'));
  const headroom = text.split('\n').find(line => line.startsWith('set settings') && line.includes('geo:height-headroom'));
  const settings = JSON.parse(headroom.slice('set settings '.length));
  assert.equal(settings.primary.dataset, 'building-footprints');
  assert.equal(settings.secondary.dataset, 'height-bulk-districts');
  assert.ok(text.includes('"marginMeters":60'));
});

test('height-limit sources request only the fields the scene uses', () => {
  const zoningUrl = new URL(sourceRequest('zoning-districts', { tiles: true }).requestUrl);
  assert.equal(zoningUrl.searchParams.get('$select'), 'the_geom,:id as source_id,zoning_sim,gen,districtna');
  const heights = sourceRequest('height-bulk-districts');
  assert.equal(new URL(heights.requestUrl).pathname, '/resource/h9wh-cg3m.geojson');
  assert.equal(heights.license.id, 'Public Domain U.S. Government');
  assert.equal(sourceRequest('zoning-districts').license.id, 'PDDL');
});

test('translucent envelope meshes stay translucent in the live tile renderer', async () => {
  const { build } = registrations.find(({ type }) => type === districtTileType);
  const { graph } = (await sceneEntries()).get(name);
  const subgraph = { ...graph, nodes: graph.nodes.filter(({ name }) => ['data-height-limits', 'height-limits', 'scene-limits'].includes(name)),
    edges: graph.edges.filter(({ src, dst }) => src.node === 'data-height-limits' || (src.node === 'height-limits' && dst.node === 'scene-limits')) };
  const group = await build({ features: limits.features }, { props: { settings: {
    subgraph, target: 'scene-limits', primary: { dataset: 'height-bulk-districts' } } } });
  const materialsByName = Object.fromEntries(group.children.map(object => [object.name,
    object.children.find(child => child.isMesh)?.material ?? object.material]));
  const walls = materialsByName['height-limit-450-s-row-tall--walls'];
  assert.ok(walls?.transparent);
  assert.ok(walls.opacity < 0.5 && walls.depthWrite === false);
});
