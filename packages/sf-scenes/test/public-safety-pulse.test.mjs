import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { mapFrame } from '../src/map-graph.mjs';
import { buildSafetyMarkers } from '../src/public-safety-pulse.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'sf-public-safety-pulse';
const bbox = [-122.413, 37.777, -122.393, 37.791];
const collection = features => Response.json({ type: 'FeatureCollection', features });
const point = (coordinates, properties) =>
  ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });

test('public safety snapshots make one spatially and temporally bounded request per feed', async () => {
  for (const [key, id, geometry, timestamp, event] of [
    ['fire-ems-calls', 'nuek-vuh3', 'case_location', 'received_dttm', 'call_number'],
    ['sfpd-incidents', 'wg3w-h783', 'point', 'incident_datetime', 'incident_id'],
  ]) {
    let requests = 0;
    const features = await loadDataSf(key, bbox, {
      now: new Date('2026-12-13T09:15:00Z'),
      fetchPage: async url => {
        requests++;
        assert.equal(url.pathname, `/resource/${id}.geojson`);
        assert.equal(url.searchParams.get('$select'), `${geometry},${event}`);
        assert.equal(url.searchParams.get('$where'),
          `within_box(${geometry},37.791,-122.413,37.777,-122.393) AND ${timestamp} >= '2026-12-06T01:15:00'`);
        assert.equal(url.searchParams.get('$order'), `${timestamp} DESC,${event} DESC,:id DESC`);
        assert.equal(url.searchParams.get('$limit'), '360');
        return collection(Array.from({ length: 361 }, () => point([-122.402, 37.784], {})));
      },
    });
    assert.equal(requests, 1);
    assert.equal(features.length, 360);
  }
});

test('markers at a shared intersection have disjoint footprints without moving unpaired markers', () => {
  const origin = [-122.403, 37.784];
  const other = [-122.4, 37.784];
  const frame = mapFrame({ origin, bbox });
  const fire = { id: 'fire-ems-calls', source: { id: 'call_number' }, features: [
    point(origin, { call_number: '1' }), point(origin, { call_number: '2' }),
    point(other, { call_number: '3' }),
  ] };
  const police = { id: 'sfpd-incidents', source: { id: 'incident_id' }, features: [
    point(origin, { incident_id: '1' }),
  ] };
  const [tall, unpaired, short] = buildSafetyMarkers(fire, police, frame, { meshes: [] });
  assert.ok(tall.geometry.height > short.geometry.height);
  assert.ok(Math.max(...tall.geometry.footprint.map(([x]) => x)) < Math.min(...short.geometry.footprint.map(([x]) => x)));
  assert.equal((tall.center[0] + short.center[0]) / 2, 0);
  assert.deepEqual(unpaired.center, frame.projection.scene(frame.projection.eastNorth(other)));
});

test('SoMa pulse renders deduplicated, animated layers on real-footprint geometry and terrain', async () => {
  const entry = (await sceneEntries()).get(name);
  const coords = [[-122.4025, 37.7835], [-122.4015, 37.7835], [-122.4015, 37.7845],
    [-122.4025, 37.7845], [-122.4025, 37.7835]];
  const intersection = [-122.402, 37.784];
  const text = await buildScene(name, entry, {
    fetchTile: async () => new Response(terrariumTile(col => 31 + col / 4)),
    fetchPage: async url => {
      switch (url.pathname) {
        case '/resource/nuek-vuh3.geojson':
          return collection([point(intersection, { call_number: 'call-1' }),
            point(intersection, { call_number: 'call-1' }), point(intersection, { call_number: 'call-2' })]);
        case '/resource/wg3w-h783.geojson':
          return collection([point([-122.4, 37.784], { incident_id: 'report-1' }),
            point([-122.4, 37.784], { incident_id: 'report-1' })]);
        case '/resource/ynuv-fyni.geojson':
          return collection([{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] },
            properties: { sf16_bldgid: 'synthetic', hgt_median_m: '80' } }]);
        case '/resource/3psu-pn9h.geojson':
          return collection([]);
        default:
          assert.fail(`Unexpected feed: ${url.pathname}`);
      }
    },
  });
  checkScene(name, text);
  assert.match(text, /view bgcolor 0.016 0.026 0.048/);
  assert.match(text, /add \/geo\/district-ground geo:heightfield/);
  const extrude = id => {
    const match = text.match(new RegExp(`add /geo/${id} geo:extrude\\nset footprint .+\\nset height ([^\\n]+)\\nset base ([^\\n]+)`));
    assert.ok(match, `Missing extrude ${id}`);
    return match.slice(1).map(Number);
  };
  const [buildingHeight, buildingBase] = extrude('building-synthetic--facade');
  const [fireHeight, fireBase] = extrude('ems--1');
  const [policeHeight, policeBase] = extrude('pd--1');
  assert.ok(Math.abs(fireHeight - (22 + 20 * Math.sqrt(2))) < 0.001);
  assert.equal(fireBase, buildingBase + buildingHeight);
  assert.equal(policeHeight, 42);
  assert.ok(policeBase < fireBase);
  assert.match(text, /https:\/\/data.sf.gov\/d\/nuek-vuh3/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/wg3w-h783/);
  assert.doesNotMatch(text, /ems--2|pd--2|call-1|report-1|geo:tileSource/);
  const compiled = compileScene({ path: `${name}.c3d`, text }).value;
  const emissionAt = (frame, path) => evaluateFrame(compiled, frame).value.objects
    .find(object => object.path === path).material.emission;
  for (const path of ['/obj/ems--1', '/obj/pd--1']) {
    assert.notDeepEqual(emissionAt(0, path), emissionAt(15, path));
  }

  const unexpectedFetch = () => assert.fail('Offline scene must not fetch data');
  const offline = await buildScene(name, entry, { offline: true, fetchPage: unexpectedFetch, fetchTile: unexpectedFetch });
  assert.doesNotMatch(offline, /ems--|pd--|geo:tileSource/);
});
