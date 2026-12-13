import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAY_WHEELS_GBFS_BASE, gbfsFeedUrls } from '@sf-starter/bikeshare';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const collection = features => Response.json({ type: 'FeatureCollection', features });
const gbfsUrls = gbfsFeedUrls(BAY_WHEELS_GBFS_BASE);

const stationInfo = {
  last_updated: 1797150000,
  data: {
    stations: [
      { station_id: 'caltrain', name: '4th St at King St', lon: -122.404, lat: 37.783, capacity: 35 },
      { station_id: 'ferry', name: 'Ferry Building', lon: -122.394, lat: 37.795, capacity: 27 },
      { station_id: 'empty-dock', name: 'Market St at 6th St', lon: -122.409, lat: 37.781, capacity: 19 },
      { station_id: 'offline-dock', name: 'Howard St at 2nd St', lon: -122.398, lat: 37.787, capacity: 15 },
      { station_id: 'outside', name: 'Oakland BART', lon: -122.27, lat: 37.808, capacity: 30 },
    ],
  },
};

const stationStatus = {
  last_updated: 1797150060,
  data: {
    stations: [
      { station_id: 'caltrain', num_bikes_available: 20, num_ebikes_available: 8, num_docks_available: 15, is_installed: 1, is_renting: 1, is_returning: 1 },
      { station_id: 'ferry', num_bikes_available: 27, num_ebikes_available: 12, num_docks_available: 0, is_installed: 1, is_renting: 1, is_returning: 1 },
      { station_id: 'empty-dock', num_bikes_available: 0, num_ebikes_available: 0, num_docks_available: 19, is_installed: 1, is_renting: 1, is_returning: 1 },
      { station_id: 'offline-dock', num_bikes_available: 3, num_ebikes_available: 1, num_docks_available: 12, is_installed: 1, is_renting: 0, is_returning: 0 },
      { station_id: 'outside', num_bikes_available: 10, num_ebikes_available: 5, num_docks_available: 20, is_installed: 1, is_renting: 1, is_returning: 1 },
    ],
  },
};

test('bay-wheels builds terrain, buildings, green bikeways, and stacked GBFS station beacons with roof seating', async () => {
  const entries = await sceneEntries();
  for (const variant of ['bay-wheels', 'bay-wheels-embarcadero', 'bay-wheels-soma']) {
    assert.ok(entries.has(variant), `Expected ${variant} scene entry`);
  }

  const entry = entries.get('bay-wheels');
  const footprint = [
    [-122.4045, 37.7825], [-122.4035, 37.7825], [-122.4035, 37.7835],
    [-122.4045, 37.7835], [-122.4045, 37.7825],
  ];

  const text = await buildScene('bay-wheels', entry, {
    fetchTile: async () => new Response(terrariumTile(col => 24 + col / 5)),
    fetchPage: async url => {
      if (url.href === gbfsUrls.stationInformation) return Response.json(stationInfo);
      if (url.href === gbfsUrls.stationStatus) return Response.json(stationStatus);
      switch (url.pathname) {
        case '/resource/ynuv-fyni.geojson':
          return collection([{
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [footprint] },
            properties: { sf16_bldgid: 'hub-bldg', hgt_median_m: '60' },
          }]);
        case '/resource/3psu-pn9h.geojson':
          return collection([{
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: [[-122.406, 37.783], [-122.402, 37.783]] },
            properties: { cnn: 'st-1', streetname: 'MARKET ST' },
          }]);
        case '/resource/ygmz-vaxd.geojson':
          return collection([{
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: [[-122.406, 37.783], [-122.402, 37.783]] },
            properties: { objectid: 'bw-1', streetname: 'MARKET ST' },
          }]);
        default:
          assert.fail(`Unexpected bay-wheels fetch: ${url.href}`);
      }
    },
  });

  checkScene('bay-wheels', text);
  assert.match(text, /node \/geo\/district-ground geo:heightfield/);

  const extrudeBase = id => {
    const match = text.match(new RegExp(`node /geo/${id} geo:extrude\\nset footprint .+\\nset height ([^\\n]+)\\nset base ([^\\n]+)`));
    assert.ok(match, `Expected ${id} extrude`);
    return { height: Number(match[1]), base: Number(match[2]) };
  };

  // caltrain falls inside hub-bldg; its pad sits on the seated roof and its classic/e-bike/dock segments stack cleanly above it.
  const bldg = extrudeBase('building-hub-bldg--facade');
  const roof = bldg.base + bldg.height;
  const pad = extrudeBase('station--caltrain--pad');
  const classic = extrudeBase('station--caltrain--classic');
  const ebike = extrudeBase('station--caltrain--ebike');
  const docks = extrudeBase('station--caltrain--docks');
  assert.equal(pad.base, roof);
  assert.ok(Math.abs(classic.base - (pad.base + pad.height)) < 1e-4);
  assert.ok(Math.abs(ebike.base - (classic.base + classic.height)) < 1e-4);
  assert.ok(Math.abs(docks.base - (ebike.base + ebike.height)) < 1e-4);

  // Full, empty, and offline states emit their dedicated segments; out-of-bbox stations are excluded.
  assert.match(text, /node \/geo\/station--ferry--full geo:extrude/);
  assert.match(text, /node \/geo\/station--empty-dock--empty geo:extrude/);
  assert.match(text, /node \/geo\/station--offline-dock--offline geo:extrude/);
  assert.doesNotMatch(text, /station--outside/);

  // Green bikeway ribbons clear street ribbons along shared centerlines (no z-fighting).
  const minY = id => {
    const match = text.match(new RegExp(`node /geo/${id} geo:mesh\\nset positions \\[([^\\]]+)\\]`));
    assert.ok(match, `Expected ${id} mesh`);
    const nums = match[1].split(',').map(Number);
    let lowest = Infinity;
    for (let i = 1; i < nums.length; i += 3) lowest = Math.min(lowest, nums[i]);
    return lowest;
  };
  assert.ok(minY('street-bw-1--seg-1') > minY('street-market-st--seg-1') + 0.3,
    'Expected green bikeway ribbon to sit cleanly above street ribbon');

  // Spec 2 channel pulse expressions on e-bike / alert beacons and GBFS provenance.
  assert.match(text, /expr \/obj\/station--caltrain--ebike\/emisr/);
  assert.match(text, /https:\/\/gbfs\.lyft\.com\/gbfs\/2\.3\/bay\/gbfs\.json/);
  assert.doesNotMatch(text, /source:tiles|world haze/);

  // Offline build makes no network calls and omits live stations.
  const unexpectedFetch = () => assert.fail('Offline scene must not fetch data');
  const offline = await buildScene('bay-wheels', entry, {
    offline: true, fetchPage: unexpectedFetch, fetchTile: unexpectedFetch,
  });
  checkScene('bay-wheels', offline);
  assert.doesNotMatch(offline, /station--|source:tiles/);
});
