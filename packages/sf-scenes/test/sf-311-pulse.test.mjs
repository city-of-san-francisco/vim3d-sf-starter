import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReader } from '@constructive-3d/tiles';
import { mapFrame } from '../src/map-graph.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { build311Clusters } from '../src/sf-311-pulse.mjs';
import registrations from '../src/tile-builders.mjs';

const name = 'sf-311-pulse';
const point = (id, time, extra = {}) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [-122.415, 37.77] },
  properties: { service_request_id: id, requested_datetime: time, service_name: 'Graffiti Public',
    status_description: 'Open', analysis_neighborhood: 'Mission', ...extra },
});

test('311 case bins separate category, open age and closed status, and deduplicate case IDs', async () => {
  const entry = (await sceneEntries()).get(name);
  const frame = mapFrame(entry.config);
  const now = new Date('2026-02-10T20:00:00Z');
  const recent = point('1', '2026-02-10T10:00:00');
  const closed = point('5', '2026-02-10T09:00:00', { status_description: 'Closed' });
  const meshes = build311Clusters({ features: [
    recent, recent, point('2', '2026-02-10T08:00:00'), point('3', '2026-02-07T06:00:00'),
    point('4', '2026-02-10T09:00:00', { service_name: 'Parking Enforcement' }), closed,
    point('6', '2026-02-10T09:00:00', { analysis_neighborhood: 'Other' }),
  ] }, frame, { meshes: [] }, { now });
  assert.deepEqual(meshes.map(mesh => mesh.geometry.height), [77, 141, 77, 17]);
  assert.ok(Math.abs(meshes[0].geometry.footprint[0][0] - meshes[0].center[0] - (4 + 1.4 * Math.sqrt(2))) < 1e-8);
  assert.equal(meshes[0].color, meshes[1].color);
  assert.notEqual(meshes[0].color, meshes[2].color);
  assert.notEqual(meshes[0].emission.pulsePhase, meshes[1].emission.pulsePhase);
  assert.equal(meshes[3].emission.pulseHz, undefined);

  const [x, z] = meshes[0].center;
  const footprint = [[x - 8, z - 8], [x + 8, z - 8], [x + 8, z + 8], [x - 8, z + 8]];
  const [onRoof] = build311Clusters({ features: [recent] }, frame, { meshes: [{
    geometry: { primitive: 'extrude', footprint, base: 0, height: 33 },
    foundation: { rings: [footprint], base: 0 },
  }] }, { now });
  assert.equal(onRoof.geometry.base, 33);
  assert.ok(onRoof.terrainRoofs);
});

test('viewer loads scoped 311 cells and animates their cluster materials; offline has fictional samples only', async () => {
  const entry = (await sceneEntries()).get(name);
  const noFetch = () => assert.fail('Unexpected network request at scene build');
  const text = await buildScene(name, entry, { flat: true, fetchPage: noFetch, fetchTile: noFetch });
  checkScene(name, text);
  const configFor = layer => JSON.parse(text.match(new RegExp(`add /geo/stream-${layer}-tiles source:tiles\\nset config (.+)`))[1]);
  const config = configFor('clusters');
  const bbox = [-122.42, 37.76, -122.41, 37.78];
  const features = [];
  for await (const rows of createReader(config).query(bbox, {
    signal: new AbortController().signal,
    fetch: url => {
      assert.equal(url.pathname, '/resource/vw6y-z8j6.geojson');
      const where = url.searchParams.get('$where');
      assert.match(where, /analysis_neighborhood IN \('Mission','Tenderloin','South of Market'\)/);
      assert.match(where, /requested_datetime >= .*'P7D'::interval/);
      assert.match(where, /intersects\(point_geom, 'POLYGON \(\(-122\.42 37\.76,-122\.41 37\.76/);
      assert.match(url.searchParams.get('$order'), /^requested_datetime DESC,service_request_id DESC/);
      assert.ok(Number(url.searchParams.get('$limit')) <= config.maxFeatures);
      return Response.json({ type: 'FeatureCollection', features: [point('8', '2026-02-10T09:00:00')] });
    },
  })) features.push(...rows);
  assert.equal(features.length, 1);
  assert.equal(config.maxFeatures, 2000);
  const auxiliary = configFor('clusters-auxiliary');
  assert.equal(new URL(auxiliary.url).pathname, '/resource/ynuv-fyni.geojson');
  assert.ok(auxiliary.marginMeters > 0);
  assert.match(new URL(configFor('neighborhoods').url).searchParams.get('$where'), /nhood IN/);
  assert.doesNotMatch(text, /add \/obj\/311--/);
  const settings = JSON.parse(text.match(/add \/geo\/stream-clusters geo:sf-datasf-layer\nset settings (.+)/)[1]);
  const builder = registrations.find(({ type }) => type === 'geo:sf-datasf-layer');
  const group = await builder.build({ features }, { props: { settings } });
  const intensities = [];
  const clock = performance.now;
  try {
    for (const ms of [0, 2000, 4000]) {
      performance.now = () => ms;
      group.traverse(child => {
        if (!child.isMesh) return;
        child.onBeforeRender();
        const materials = [child.material].flat();
        assert.ok(materials.every(material => material.emissiveIntensity === materials[0].emissiveIntensity));
        intensities.push(materials[0].emissiveIntensity);
      });
    }
  } finally {
    performance.now = clock;
  }
  assert.equal(intensities.length, 3);
  assert.ok(new Set(intensities).size > 1);
  const offline = await buildScene(name, entry, { offline: true, fetchPage: noFetch, fetchTile: noFetch });
  checkScene(name, offline);
  assert.doesNotMatch(offline, /source:tiles/);
  assert.match(offline, /expr \/obj\/311--\w+\/emisr .*\$T \* 0\.125 \+ /);
});
