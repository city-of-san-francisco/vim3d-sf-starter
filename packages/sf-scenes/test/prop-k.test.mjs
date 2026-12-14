import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { propKDates, solarSweep } from '../src/prop-k.mjs';
import { buildScene, sceneEntries } from '../src/scene.mjs';

test('the ordinance-hour sweep tracks the seasonal sun in Pacific local time', () => {
  const summer = solarSweep(propKDates['prop-k-park-shadows-summer']);
  const winter = solarSweep(propKDates['prop-k-park-shadows-winter']);
  assert.ok(Math.abs(summer[0].minutes - (6 * 60 + 48)) < 5);
  assert.ok(Math.abs(summer.at(-1).minutes - (19 * 60 + 35)) < 5);
  assert.ok(Math.abs(winter[0].minutes - (8 * 60 + 21)) < 5);
  assert.ok(Math.abs(winter.at(-1).minutes - (15 * 60 + 54)) < 5);
  assert.ok(summer[0].direction[0] > 0 && summer.at(-1).direction[0] < 0);
  assert.ok(Math.max(...summer.map(s => s.elevation)) > 75);
  assert.ok(Math.max(...winter.map(s => s.elevation)) < 30);
  assert.ok([...summer, ...winter].every(s => s.elevation > 0));
});

const polygon = (x, y, dx = 0.00035, dy = 0.0003) => ({ type: 'Polygon',
  coordinates: [[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]] });
const feature = (geometry, properties) => ({ type: 'Feature', geometry, properties });
const collection = (...features) => Response.json({ type: 'FeatureCollection', features });
const fixtureFetch = async (request, options) => {
  const url = new URL(request);
  if (url.hostname === 'nominatim.openstreetmap.org') {
    assert.equal(options.headers['user-agent'], 'vim3d-sf-starter (https://github.com/san-francisco-data/vim3d-sf-starter)');
    return Response.json([
      { osm_type: 'relation', osm_id: 8524888, geojson: polygon(-122.397, 37.789) },
      { osm_type: 'way', osm_id: 28842443, geojson: polygon(-122.402, 37.785) },
    ]);
  }
  assert.match(url.searchParams.get('$where'), /intersects\(/);
  if (url.pathname.includes('gtr9-ntp6')) {
    assert.match(url.searchParams.get('$where'), /property_name = 'Union Square'/);
    return collection(feature(polygon(-122.407, 37.788), { objectid: '1' }));
  }
  assert.match(url.pathname, /ynuv-fyni\.geojson/);
  assert.match(url.searchParams.get('$where'), /hgt_median_m::number >= 1/);
  return collection(feature(polygon(-122.3966, 37.789), { sf16_bldgid: '1', hgt_median_m: '90' }));
};

test('the live recipe compiles native building and park geometry and drives the shadow cells with the sun', async () => {
  const name = 'prop-k-park-shadows';
  const entries = await sceneEntries();
  for (const variant of Object.keys(propKDates)) assert.ok(entries.has(variant));
  const text = await buildScene(name, entries.get(name), { fetchPage: fixtureFetch });
  assert.match(text, /node \/geo\/b-1-1 geo:extrude/);
  assert.match(text, /Salesforce-Park: \d+\.\d% sampled area-time/);
  assert.match(text, /Yerba-Buena: \d+\.\d% sampled area-time/);
  const compiled = compileScene({ path: name + '.vim3d', text });
  assert.equal(compiled.diagnostics, undefined, JSON.stringify(compiled.diagnostics));
  function frameAt(frame) {
    const snapshot = evaluateFrame(compiled.value, frame);
    assert.equal(snapshot.diagnostics, undefined, JSON.stringify(snapshot.diagnostics));
    return snapshot.value.objects;
  }
  const morning = frameAt(0), afternoon = frameAt(510), loop = frameAt(540);
  const byName = (items, name) => items.find(object => object.path === `/obj/${name}`);
  assert.ok(byName(morning, 'sun').light.direction[0] < -0.9);
  assert.ok(byName(afternoon, 'sun').light.direction[0] > 0.9);
  const shades = morning.filter(object => object.path.startsWith('/obj/Salesforce-Park-s'));
  assert.ok(shades.some(object => object.parameters.diffg < 0.2
    && afternoon.find(other => other.path === object.path).parameters.diffg > 0.6));
  assert.deepEqual(byName(loop, 'sun').light.direction, byName(morning, 'sun').light.direction);
});

test('offline recipe does not fetch or report observed shade', async () => {
  const name = 'prop-k-park-shadows-winter';
  const text = await buildScene(name, (await sceneEntries()).get(name), { offline: true, fetchPage() {
    assert.fail('Offline recipe attempted a network request');
  } });
  assert.match(text, /Offline: public geometry omitted/);
  assert.doesNotMatch(text, /sampled area-time/);
});

test('park sampling excludes cells inside building volumes but retains a deck above a roof', async () => {
  const name = 'prop-k-park-shadows';
  const text = await buildScene(name, (await sceneEntries()).get(name), {
    fetchPage(request, options) {
      if (!new URL(request).pathname.includes('ynuv-fyni')) return fixtureFetch(request, options);
      return collection(
        feature(polygon(-122.4021, 37.7849, 0.0006, 0.0006), { sf16_bldgid: '1', hgt_median_m: '5' }),
        feature(polygon(-122.3971, 37.7889, 0.0006, 0.0006), { sf16_bldgid: '2', hgt_median_m: '15' }),
      );
    },
  });
  assert.match(text, /node \/geo\/b-1-1 geo:extrude/);
  assert.doesNotMatch(text, /node \/geo\/Yerba-Buena-s/);
  assert.match(text, /Yerba-Buena: no exposed park cells/);
  assert.match(text, /node \/geo\/Salesforce-Park-s/);
  assert.match(text, /Salesforce-Park: 0\.0% sampled area-time/);
});
