import { daylight, solarPosition } from '@constructive-3d/core';

export const MINUTES_PER_DAY = 1440;
const MINUTE_MS = 60_000;
const DAY_MS = MINUTES_PER_DAY * MINUTE_MS;
// Apparent elevation of the sun's centre when its upper limb touches the horizon.
export const SUNRISE_ELEVATION = -0.27;

export const TIME_CYCLE_SPEEDS = Object.freeze([
  { id: 'paused', label: 'Paused', minutesPerSecond: 0 },
  { id: 'real', label: 'Real time', minutesPerSecond: 1 / 60 },
  { id: 'slow', label: '1 min/s', minutesPerSecond: 1 },
  { id: 'fast', label: '10 min/s', minutesPerSecond: 10 },
  { id: 'timelapse', label: '1 hr/s', minutesPerSecond: 60 },
]);

const offsetFormats = new Map();

export function timeZoneOffset(epochMs, timeZone) {
  let format = offsetFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
    offsetFormats.set(timeZone, format);
  }
  const name = format.formatToParts(epochMs).find(part => part.type === 'timeZoneName')?.value ?? '';
  const match = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(name);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) : 0;
}

export function zonedEpoch(date, minutes, timeZone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Expected YYYY-MM-DD date, got ${date}`);
  const local = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) + minutes * MINUTE_MS;
  const guess = local - timeZoneOffset(local, timeZone) * MINUTE_MS;
  return local - timeZoneOffset(guess, timeZone) * MINUTE_MS;
}

export function zonedParts(epochMs, timeZone) {
  const local = epochMs + timeZoneOffset(epochMs, timeZone) * MINUTE_MS;
  const midnight = Math.floor(local / DAY_MS) * DAY_MS;
  return { date: new Date(midnight).toISOString().slice(0, 10), minutes: (local - midnight) / MINUTE_MS };
}

export function parseClock(text) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

export function formatClock(minutes) {
  const total = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(total / 60), mins = total % 60;
  return `${hours % 12 || 12}:${String(mins).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function refine(low, high, rising, elevationAt, horizon) {
  for (let step = 0; step < 14; step++) {
    const mid = (low + high) / 2;
    if ((elevationAt(mid) >= horizon) === rising) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}

export function sunEvents(date, { lat, lon }, timeZone, horizon = SUNRISE_ELEVATION) {
  const elevationAt = minutes => solarPosition(zonedEpoch(date, minutes, timeZone), lat, lon).elevation;
  let sunrise, sunset, noon = 0, highest = -Infinity;
  let previous = elevationAt(0);
  for (let minutes = 10; minutes <= MINUTES_PER_DAY; minutes += 10) {
    const elevation = elevationAt(minutes);
    if (elevation > highest) { highest = elevation; noon = minutes; }
    if (sunrise === undefined && previous < horizon && elevation >= horizon) {
      sunrise = refine(minutes - 10, minutes, true, elevationAt, horizon);
    }
    if (previous >= horizon && elevation < horizon) sunset = refine(minutes - 10, minutes, false, elevationAt, horizon);
    previous = elevation;
  }
  for (let minutes = noon - 10; minutes <= noon + 10; minutes++) {
    const elevation = elevationAt(minutes);
    if (elevation > highest) { highest = elevation; noon = minutes; }
  }
  return { sunrise, noon, sunset, midnight: (noon + MINUTES_PER_DAY / 2) % MINUTES_PER_DAY };
}

export function timePresets(events) {
  return [
    { id: 'sunrise', label: 'Sunrise', minutes: events.sunrise ?? 6 * 60 },
    { id: 'noon', label: 'Noon', minutes: events.noon },
    { id: 'sunset', label: 'Sunset', minutes: events.sunset ?? 18 * 60 },
    { id: 'night', label: 'Night', minutes: events.midnight },
  ];
}

export function timeOfDayWorld(settings, epochMs) {
  const { origin, timezone, sun: sunLight = true, skyLightIntensity = 1, sunIntensity = 1, skyLighting = false,
    haze, environment } = settings;
  const sun = solarPosition(epochMs, origin.lat, origin.lon);
  return {
    origin, ...(timezone && { timezone }), time: new Date(epochMs).toISOString(), epochMs,
    sun, daylight: daylight(sun.elevation), sky: true, skyLighting, sunLight, skyLightIntensity, sunIntensity,
    ...(haze && { haze }), ...(environment && { environment }),
  };
}
