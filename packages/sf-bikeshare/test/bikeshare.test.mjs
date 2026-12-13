import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BAY_WHEELS_GBFS_BASE,
  classifyStation,
  ebikeCount,
  gbfsFeedUrls,
  joinGbfsStations,
  loadGbfsStations,
  stationBeaconHeights,
  stationsToFeatureCollection,
} from '../src/index.mjs';

const infoPayload = {
  last_updated: 1797150000,
  data: {
    stations: [
      { station_id: 'caltrain', name: '4th St at King St', short_name: 'SF-I28', lon: -122.3944, lat: 37.7764, capacity: 35, is_charging: true },
      { station_id: 'ferry', name: 'Ferry Building', short_name: 'SF-E29', lon: -122.3937, lat: 37.7953, capacity: 27 },
      { station_id: 'empty-st', name: 'Market St at 6th St', short_name: 'SF-H23', lon: -122.4092, lat: 37.7815, capacity: 19 },
      { station_id: 'offline-st', name: 'Howard St at 2nd St', short_name: 'SF-G27', lon: -122.3982, lat: 37.7867, capacity: 15 },
      { station_id: 'oakland', name: '19th St BART', short_name: 'OK-01', lon: -122.2686, lat: 37.8084, capacity: 31 },
    ],
  },
};

const statusPayload = {
  last_updated: 1797150060,
  data: {
    stations: [
      { station_id: 'caltrain', num_bikes_available: 24, num_ebikes_available: 10, num_docks_available: 11, is_installed: 1, is_renting: 1, is_returning: 1, last_reported: 1797150055 },
      { station_id: 'ferry', num_bikes_available: 27, vehicle_types_available: [{ vehicle_type_id: '1', count: 12 }, { vehicle_type_id: '2', count: 15 }], num_docks_available: 0, is_installed: 1, is_renting: 1, is_returning: 1 },
      { station_id: 'empty-st', num_bikes_available: 0, num_ebikes_available: 0, num_docks_available: 19, is_installed: 1, is_renting: 1, is_returning: 1 },
      { station_id: 'offline-st', num_bikes_available: 4, num_ebikes_available: 2, num_docks_available: 11, is_installed: 1, is_renting: 0, is_returning: 0 },
      { station_id: 'oakland', num_bikes_available: 15, num_ebikes_available: 8, num_docks_available: 16, is_installed: 1, is_renting: 1, is_returning: 1 },
    ],
  },
};

test('joinGbfsStations filters to bbox, computes classic/e-bike splits, and classifies states', () => {
  const sfBox = [-122.422, 37.768, -122.386, 37.798];
  const stations = joinGbfsStations(infoPayload, statusPayload, { bbox: sfBox });
  assert.deepEqual(stations.map(s => s.stationId), ['caltrain', 'ferry', 'empty-st', 'offline-st']);

  const caltrain = stations.find(s => s.stationId === 'caltrain');
  assert.equal(caltrain.classicAvailable, 14);
  assert.equal(caltrain.ebikesAvailable, 10);
  assert.equal(caltrain.docksAvailable, 11);
  assert.equal(caltrain.state, 'balanced');
  assert.equal(caltrain.isCharging, true);

  const ferry = stations.find(s => s.stationId === 'ferry');
  assert.equal(ferry.ebikesAvailable, 15);
  assert.equal(ferry.classicAvailable, 12);
  assert.equal(ferry.state, 'full');

  assert.equal(stations.find(s => s.stationId === 'empty-st').state, 'empty');
  assert.equal(stations.find(s => s.stationId === 'offline-st').state, 'offline');
});

test('joinGbfsStations marks stale station readings as offline', () => {
  const staleStatus = {
    last_updated: 1797150060,
    data: {
      stations: [
        { station_id: 'caltrain', num_bikes_available: 0, num_ebikes_available: 0, num_docks_available: 35, is_installed: 1, is_renting: 1, is_returning: 1, last_reported: 1797150060 - 10 * 86400 },
        { station_id: 'ferry', num_bikes_available: 12, num_ebikes_available: 4, num_docks_available: 15, is_installed: 1, is_renting: 1, is_returning: 1, last_reported: 0 },
      ],
    },
  };
  const stations = joinGbfsStations(infoPayload, staleStatus, { bbox: [-122.422, 37.768, -122.386, 37.798] });
  const caltrain = stations.find(s => s.stationId === 'caltrain');
  assert.equal(caltrain.isStale, true);
  assert.equal(caltrain.state, 'offline');
  const ferry = stations.find(s => s.stationId === 'ferry');
  assert.equal(ferry.isStale, true);
  assert.equal(ferry.state, 'offline');
});

test('ebikeCount and classifyStation handle vehicle_types_available fallback and thresholds', () => {
  assert.equal(ebikeCount({ vehicle_types_available: [{ vehicle_type_id: '2', count: 7 }] }), 7);
  assert.equal(classifyStation({ bikesAvailable: 2, docksAvailable: 18, capacity: 20, isInstalled: true, isRenting: true }), 'low');
  assert.equal(classifyStation({ bikesAvailable: 17, docksAvailable: 3, capacity: 20, isInstalled: true, isRenting: true }), 'high');
  assert.equal(classifyStation({ bikesAvailable: 10, docksAvailable: 10, capacity: 20, isInstalled: false, isRenting: true }), 'offline');
});

test('stationBeaconHeights produces positive stacked segments and status stubs', () => {
  const active = stationBeaconHeights({ classicAvailable: 8, ebikesAvailable: 6, docksAvailable: 10, state: 'balanced' });
  assert.ok(active.classicHeightM > 0 && active.ebikeHeightM > 0 && active.docksHeightM > 0);
  assert.equal(active.statusHeightM, 0);

  const empty = stationBeaconHeights({ classicAvailable: 0, ebikesAvailable: 0, docksAvailable: 19, state: 'empty' });
  assert.equal(empty.classicHeightM, 0);
  assert.ok(empty.statusHeightM > 0);
});

test('loadGbfsStations fetches both GBFS 2.3 feeds and emits GeoJSON Point features', async () => {
  const seen = [];
  const urls = gbfsFeedUrls(BAY_WHEELS_GBFS_BASE);
  const result = await loadGbfsStations({
    bbox: [-122.422, 37.768, -122.386, 37.798],
    fetchPage: async url => {
      seen.push(url.href);
      if (url.href === urls.stationInformation) return Response.json(infoPayload);
      if (url.href === urls.stationStatus) return Response.json(statusPayload);
      assert.fail(`Unexpected URL: ${url.href}`);
    },
  });
  assert.equal(seen.length, 2);
  assert.equal(result.lastUpdated, 1797150060);
  assert.equal(result.features.length, 4);
  const collection = stationsToFeatureCollection(result.stations, { lastUpdated: result.lastUpdated });
  assert.equal(collection.type, 'FeatureCollection');
  assert.deepEqual(collection.features[0].geometry, { type: 'Point', coordinates: [-122.3944, 37.7764] });
});
