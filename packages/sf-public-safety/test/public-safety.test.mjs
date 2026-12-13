import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countByIntersection, snapshotCutoff } from '../src/index.mjs';

const point = (id, coordinates) => ({ geometry: { type: 'Point', coordinates }, properties: { event_id: id } });

test('the seven-day cutoff uses the local time at the cutoff, including across DST', () => {
  assert.equal(snapshotCutoff(new Date('2026-03-11T17:30:00Z')), '2026-03-04T09:30:00');
});

test('distinct events are counted at their first valid published intersection', () => {
  const first = [-122.4, 37.78];
  const second = [-122.405, 37.78];
  assert.deepEqual(countByIntersection([
    point('1', null), point('1', first), point('1', second), point('2', first), point('3', second),
    point('4', [undefined, 37.78]), point('5', [-122.4, 99]), point('', second),
    { geometry: { type: 'LineString', coordinates: [first, second] }, properties: { event_id: '6' } },
  ], 'event_id'), [{ coordinates: first, count: 2 }, { coordinates: second, count: 1 }]);
});
