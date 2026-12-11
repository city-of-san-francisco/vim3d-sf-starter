import assert from 'node:assert/strict';
import test from 'node:test';
import { lampGlow } from '../src/drive-streetlights.mjs';
import {
  formatClock, parseClock, sunEvents, timeOfDayWorld, timePresets, timeZoneOffset, zonedEpoch, zonedParts,
} from '../src/time-of-day.mjs';

const zone = 'America/Los_Angeles';
const sf = { lat: 37.7783, lon: -122.4202, elevation: 0 };

test('zoned clock time round-trips through Pacific daylight and standard time', () => {
  assert.equal(new Date(zonedEpoch('2026-09-18', 18 * 60 + 8, zone)).toISOString(), '2026-09-19T01:08:00.000Z');
  assert.equal(new Date(zonedEpoch('2026-12-01', 10 * 60 + 30, zone)).toISOString(), '2026-12-01T18:30:00.000Z');
  assert.equal(timeZoneOffset(Date.parse('2026-07-01T12:00:00Z'), zone), -7 * 60);
  assert.equal(timeZoneOffset(Date.parse('2026-01-01T12:00:00Z'), zone), -8 * 60);
  assert.deepEqual(zonedParts(Date.parse('2026-09-18T18:08:00-07:00'), zone), { date: '2026-09-18', minutes: 18 * 60 + 8 });
  assert.deepEqual(zonedParts(Date.parse('2026-09-18T23:59:00-07:00'), zone), { date: '2026-09-18', minutes: 1439 });
});

test('clock parsing and formatting use 24-hour input and 12-hour display', () => {
  assert.equal(parseClock('06:45'), 405);
  assert.equal(parseClock('23:59'), 1439);
  assert.equal(parseClock('24:00'), undefined);
  assert.equal(parseClock('7pm'), undefined);
  assert.equal(formatClock(0), '12:00 AM');
  assert.equal(formatClock(12 * 60 + 5), '12:05 PM');
  assert.equal(formatClock(19 * 60 + 13.4), '7:13 PM');
});

test('San Francisco sun events match the almanac within a few minutes', () => {
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 4, `${formatClock(actual)} vs ${formatClock(expected)}`);
  const autumn = sunEvents('2026-09-18', sf, zone);
  near(autumn.sunrise, 6 * 60 + 55);
  near(autumn.sunset, 19 * 60 + 13);
  near(autumn.noon, 13 * 60 + 4);
  near(autumn.midnight, 1 * 60 + 4);
  const winter = sunEvents('2026-12-21', sf, zone);
  near(winter.sunrise, 7 * 60 + 21);
  near(winter.sunset, 16 * 60 + 54);
  assert.deepEqual(timePresets(autumn).map(({ id }) => id), ['sunrise', 'noon', 'sunset', 'night']);
});

test('time-of-day world turns the sky on and runs from starry night to full daylight', () => {
  const settings = { origin: sf, timezone: zone, datetime: '2026-09-18T18:08:00-07:00', timescale: 1,
    sky: false, sun: true, skyLightIntensity: 0.91, sunIntensity: 1.34 };
  const { sunrise, noon, sunset, midnight } = sunEvents('2026-09-18', sf, zone);
  const at = minutes => timeOfDayWorld(settings, zonedEpoch('2026-09-18', minutes, zone));
  const night = at(midnight), dawn = at(sunrise), day = at(noon), dusk = at(sunset);
  assert.equal(day.sky, true);
  assert.equal(day.sunLight, true);
  assert.equal(day.sunIntensity, 1.34);
  assert.equal(day.daylight, 1);
  assert.equal(night.daylight, 0);
  assert.ok(night.sun.elevation < -18);
  for (const twilight of [dawn, dusk]) {
    assert.ok(twilight.daylight > 0.2 && twilight.daylight < 0.8, `twilight daylight ${twilight.daylight}`);
    assert.ok(Math.abs(twilight.sun.elevation) < 1);
  }
  assert.ok(dawn.sun.azimuth < 180 && dusk.sun.azimuth > 180);
  assert.equal(day.time, new Date(day.epochMs).toISOString());
});

test('streetlight lenses glow brighter after dark', () => {
  assert.equal(lampGlow(1), 0.65);
  assert.equal(lampGlow(0), 2.4);
  assert.ok(lampGlow(0.5) > lampGlow(1) && lampGlow(0.5) < lampGlow(0));
});
