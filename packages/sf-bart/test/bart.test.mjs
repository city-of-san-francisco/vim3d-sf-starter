import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import gtfsRealtime from 'gtfs-realtime-bindings';
import { BART_GTFS, BART_TRIP_UPDATES, loadBartCorridor, parseBartSchedule, predictedTrains } from '../src/index.mjs';

const { FeedMessage } = gtfsRealtime.transit_realtime;
const stationIds = ['EMBR', 'WOAK'];
const tables = {
  stops: `stop_id,parent_station,stop_name,location_type,stop_lon,stop_lat
EMBR,,"Embarcadero, SF",1,-122.39,37.79
WOAK,,West Oakland,1,-122.30,37.80
A,EMBR,Embarcadero,0,-122.39,37.79
B,WOAK,West Oakland,0,-122.30,37.80
A1,EMBR,Entrance,2,-122.389,37.79`,
  trips: `route_id,trip_id,shape_id
1,trip,east
1,reverse,west`,
  routes: 'route_id,route_color\n1,FFFF33',
  shapes: `shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence
east,-122.30,37.80,3
east,-122.36,37.81,2
east,-122.39,37.79,1
west,-122.30,37.80,1
west,-122.36,37.81,2
west,-122.39,37.79,3`,
  stop_times: `trip_id,arrival_time,departure_time,stop_id,stop_sequence
trip,23:59:00,23:59:00,A,4
trip,24:05:00,24:05:20,B,5
reverse,20:10:00,20:10:30,B,1
reverse,20:16:30,20:17:00,A,2`,
};
const zip = zipSync(Object.fromEntries(Object.entries(tables).map(([k, v]) => [`${k}.txt`, strToU8(v)])));
const time = 1_800_000_000;
const event = (stopId, arrival, departure, scheduleRelationship = 0) => ({
  stopId, scheduleRelationship, arrival: { time: time + arrival }, departure: { time: time + departure },
});
const feed = (...entities) => ({ header: { gtfsRealtimeVersion: '2.0', timestamp: time }, entity: entities });
const entity = (tripId, stopTimeUpdate, scheduleRelationship = 0) => ({
  id: tripId, tripUpdate: { trip: { tripId, scheduleRelationship }, stopTimeUpdate },
});
const schedule = parseBartSchedule(zip, stationIds);

test('static GTFS sorts points and clips direction-specific track at platforms', () => {
  assert.equal(schedule.stations[0].name, 'Embarcadero, SF');
  assert.deepEqual(schedule.entrances, [{ id: 'A1', parent: 'EMBR', coordinate: [-122.389, 37.79] }]);
  assert.deepEqual(schedule.segments.map(({ direction, coordinates }) => [direction, coordinates]), [
    [1, [[-122.39, 37.79], [-122.36, 37.81], [-122.30, 37.80]]],
    [-1, [[-122.30, 37.80], [-122.36, 37.81], [-122.39, 37.79]]],
  ]);
});

test('predictions use a real upstream departure and estimate it when past updates are gone', () => {
  const { timestamp, trains } = predictedTrains(schedule, feed(
    entity('trip', [event('B', 120, 150)]),
    entity('reverse', [event('B', -110, -90), event('A', 260, 280)]),
  ), { now: time });
  assert.equal(timestamp, time);
  assert.deepEqual(trains.map(({ id, color, legs: [{ departure, arrival, dwellEnd }] }) =>
    ({ id, color, departure, arrival, dwellEnd })), [
    { id: 'trip', color: '#FFFF33', departure: -240, arrival: 120, dwellEnd: 150 },
    { id: 'reverse', color: '#FFFF33', departure: -90, arrival: 260, dwellEnd: 280 },
  ]);
});

test('no out-of-window, skipped, canceled, unknown or stale trains', () => {
  const snapshot = feed(
    entity('trip', [event('B', 600, 620)]),
    entity('trip', [event('B', 100, 120, 1)]),
    entity('reverse', [event('A', 10, 30)], 3),
    entity('not-scheduled', [event('B', 20, 40)]),
  );
  assert.deepEqual(predictedTrains(schedule, snapshot, { now: time }).trains, []);
  assert.throws(() => predictedTrains(schedule, snapshot, { now: time + 301 }), /not a fresh full snapshot/);
});

test('loader uses two keyless endpoint requests, degrades to static geometry on realtime outage', async () => {
  const updates = feed(entity('trip', [event('B', 120, 150)]));
  for (const available of [true, false]) {
    const requests = [], warnings = [];
    const result = await loadBartCorridor({ stationIds, now: time, warn: msg => warnings.push(msg), fetchPage: async url => {
      requests.push(url.href);
      if (url.href === BART_GTFS) return new Response(zip);
      return available ? new Response(FeedMessage.encode(FeedMessage.fromObject(updates)).finish())
        : new Response(null, { status: 503 });
    } });
    assert.deepEqual(requests, [BART_GTFS, BART_TRIP_UPDATES]);
    assert.equal(result.stations.length, 2);
    assert.equal(result.trains.length, available ? 1 : 0);
    assert.equal(warnings.length, available ? 0 : 1);
  }
});
