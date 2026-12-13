import assert from 'node:assert/strict';
import test from 'node:test';
import { businessSector, businessStatus, corridorVitality, latestScoredInspections, scoreTier, violationRisk } from '../src/index.mjs';

test('inspection bands include boundary scores and reject missing or invalid values', () => {
  assert.deepEqual([100, '90', 89, 80, 79, 70, 69, 0].map(value => scoreTier(value).id),
    ['90-plus', '90-plus', '80s', '80s', '70s', '70s', 'below-70', 'below-70']);
  for (const value of [null, undefined, '', ' ', 101, -1, 'bad', false]) assert.equal(scoreTier(value), undefined);
  assert.deepEqual(['Low Risk', ' Moderate Risk ', 'High Risk', '', null].map(violationRisk),
    ['low', 'moderate', 'high', 'unknown', 'unknown']);
});

test('only the latest scored inspection counts and its worst violation wins', () => {
  const row = { business_id: '1', inspection_id: 'a', inspection_date: '2019-01-01', inspection_score: '88' };
  const latest = { ...row, inspection_id: 'b', inspection_date: '2019-02-01', inspection_score: '95' };
  assert.deepEqual(latestScoredInspections([
    { ...latest, risk_category: 'Moderate Risk' }, { ...row, risk_category: 'High Risk' },
    { ...latest, risk_category: 'High Risk' }, { ...latest, risk_category: 'Low Risk' },
    { ...latest, inspection_date: '2019-03-01', inspection_score: null }, { ...row, inspection_date: 'bad' },
  ]).map(({ score, risk }) => [score, risk]), [[95, 'high']]);
  assert.deepEqual(latestScoredInspections([]), []);
});

test('vitality counts open locations, recent churn, and reported sectors separately', () => {
  const row = { data_as_of: '2026-12-12', location_start_date: '2023-02-01', self_reported_naics_code: '722511' };
  const opened = { ...row, location_start_date: '2026-03-15', self_reported_naics_code: '4521' };
  const closed = { ...row, location_end_date: '2026-01-01' };
  assert.equal(businessStatus({ ...row, administratively_closed: '***Administratively Closed' }), 'inactive');
  assert.equal(businessStatus({ ...row, location_end_date: '2024-01-01' }), 'inactive');
  assert.equal(businessStatus({ ...row, location_end_date: 'bad' }), 'unknown');
  assert.equal(businessStatus({ ...row, location_start_date: '2027-01-01' }), 'unknown');
  assert.deepEqual(['722410', '722511', '711310', '541', '442', undefined, 'retail'].map(businessSector),
    ['arts-nightlife', 'food', 'arts-nightlife', 'services', 'retail', 'other', 'other']);
  assert.deepEqual(corridorVitality([row, opened, closed, { ...row, location_end_date: '2024-01-01' }]), {
    active: 2, opened: 1, closed: 1, index: 2, sectors: {
      food: 1, retail: 1, 'arts-nightlife': 0, services: 0, other: 0,
    },
  });
  assert.equal(corridorVitality([]).index, 0);
});
