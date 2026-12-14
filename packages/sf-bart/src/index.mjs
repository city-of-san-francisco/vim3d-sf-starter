import { parse } from 'csv-parse/sync';
import { strFromU8, unzipSync } from 'fflate';
import gtfsRealtime from 'gtfs-realtime-bindings';

export const BART_GTFS = 'https://www.bart.gov/dev/schedules/google_transit.zip';
export const BART_TRIP_UPDATES = 'https://api.bart.gov/gtfsrt/tripupdate.aspx';
export const MARKET_STOPS = ['CIVC', 'POWL', 'MONT', 'EMBR', 'WOAK'];

const tables = ['routes', 'stops', 'trips', 'shapes', 'stop_times'];
const list = (map, key) => {
  if (!map.has(key)) map.set(key, []);
  return map.get(key);
};
const point = (lon, lat) => [Number(lon), Number(lat)];
const distance = (a, b) => Math.hypot(
  (b[0] - a[0]) * Math.cos((a[1] + b[1]) * Math.PI / 360), b[1] - a[1],
);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function snap(points, target) {
  let best;
  const scale = Math.cos(target[1] * Math.PI / 180);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = (b[0] - a[0]) * scale, dy = b[1] - a[1];
    const squared = dx * dx + dy * dy;
    if (!squared) continue;
    const t = Math.max(0, Math.min(1, (((target[0] - a[0]) * scale * dx) + (target[1] - a[1]) * dy) / squared));
    const coordinate = lerp(a, b, t), offset = distance(target, coordinate);
    if (!best || offset < best.offset) best = { index: i - 1 + t, coordinate, offset };
  }
  return best;
}

function shapeSlice(points, from, to) {
  if (!from || !to || from.index >= to.index) return null;
  return [from.coordinate, ...points.slice(Math.floor(from.index) + 1, Math.ceil(to.index)), to.coordinate]
    .filter((p, i, path) => !i || distance(p, path[i - 1]) > 1e-9);
}

function clock(value) {
  if (!/^\d+:\d{2}:\d{2}$/.test(value)) return NaN;
  const [h, m, s] = value.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

export function parseBartSchedule(zip, stationIds = MARKET_STOPS) {
  const files = unzipSync(zip, { filter: ({ name }) => tables.some(table => name === `${table}.txt`) });
  const rows = table => parse(files[`${table}.txt`], { columns: true, bom: true, skip_empty_lines: true });
  const stations = new Map(), platforms = new Map(), entrances = [];
  for (const row of rows('stops')) {
    const { stop_id: id, parent_station: parent, stop_name: name, location_type: type, stop_lon, stop_lat } = row;
    const coordinate = point(stop_lon, stop_lat);
    if (stationIds.includes(id) && type === '1') stations.set(id, { id, name, coordinate });
    if (stationIds.includes(parent) && (type === '0' || type === '')) platforms.set(id, { parent, coordinate });
    if (stationIds.includes(parent) && type === '2') entrances.push({ id, parent, coordinate });
  }
  const stops = new Map(), shapeIds = new Set();
  for (const row of rows('stop_times')) {
    if (platforms.has(row.stop_id)) list(stops, row.trip_id).push(row);
  }
  const trips = rows('trips').filter(row => {
    if ((stops.get(row.trip_id)?.length ?? 0) < 2 || !row.shape_id) return false;
    shapeIds.add(row.shape_id);
    return true;
  });
  const shapes = new Map();
  for (const row of rows('shapes')) {
    if (shapeIds.has(row.shape_id)) list(shapes, row.shape_id)
      .push({ order: Number(row.shape_pt_sequence), coordinate: point(row.shape_pt_lon, row.shape_pt_lat) });
  }
  const paths = new Map([...shapes].map(([id, points]) =>
    [id, points.sort((a, b) => a.order - b.order).map(row => row.coordinate)]));
  const colors = new Map(rows('routes').map(row =>
    [row.route_id, /^[\da-f]{6}$/i.test(row.route_color) ? `#${row.route_color}` : '#addef2']));
  const segments = new Map(), tripsById = new Map();
  for (const { trip_id: id, shape_id: shape, route_id: route } of trips) {
    if (!paths.has(shape)) continue;
    const tripStops = stops.get(id).sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    const legs = [];
    for (let i = 1; i < tripStops.length; i++) {
      const a = tripStops[i - 1], b = tripStops[i];
      if (Number(b.stop_sequence) - Number(a.stop_sequence) !== 1) continue;
      const from = platforms.get(a.stop_id), to = platforms.get(b.stop_id);
      const direction = stationIds.indexOf(to.parent) - stationIds.indexOf(from.parent);
      if (Math.abs(direction) !== 1) continue;
      const key = JSON.stringify([shape, a.stop_id, b.stop_id]);
      if (!segments.has(key)) {
        const path = paths.get(shape);
        const coordinates = shapeSlice(path, snap(path, from.coordinate), snap(path, to.coordinate));
        segments.set(key, coordinates?.length > 1 ? { coordinates, from: from.parent, to: to.parent, direction } : null);
      }
      const segment = segments.get(key);
      if (segment) legs.push({ segment, from: a.stop_id, to: b.stop_id, fromSequence: Number(a.stop_sequence),
        toSequence: Number(b.stop_sequence), duration: clock(b.arrival_time) - clock(a.departure_time) });
    }
    if (legs.length) tripsById.set(id, { color: colors.get(route) ?? '#addef2', legs });
  }
  return { stations: stationIds.flatMap(id => stations.has(id) ? [stations.get(id)] : []), entrances,
    segments: [...segments.values()].filter(Boolean), trips: tripsById };
}

function eventTime(time) {
  const timestamp = Number(time);
  return Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : undefined;
}

export function predictedTrains(schedule, feed, { now = Date.now() / 1000, horizon = 180, maxAge = 300 } = {}) {
  const timestamp = eventTime(feed.header?.timestamp);
  if (timestamp === undefined || now - timestamp > maxAge || timestamp - now > 60
    || feed.header.incrementality === 1) throw new Error('BART trip updates are not a fresh full snapshot');
  const trains = new Map();
  for (const { isDeleted, tripUpdate } of feed.entity ?? []) {
    const trip = tripUpdate?.trip;
    if (isDeleted || !trip || (trip.scheduleRelationship ?? 0) !== 0) continue;
    const { tripId } = trip;
    const scheduled = schedule.trips.get(tripId);
    if (!scheduled) continue;
    const byStop = new Map(), bySequence = new Map();
    for (const update of tripUpdate.stopTimeUpdate ?? []) {
      if (update.stopId) byStop.set(update.stopId, update);
      if (update.stopSequence !== undefined) bySequence.set(update.stopSequence, update);
    }
    const prediction = (id, sequence) => byStop.get(id) ?? bySequence.get(sequence);
    const legs = [];
    for (const { segment, from, to, fromSequence, toSequence, duration } of scheduled.legs) {
      const previous = prediction(from, fromSequence), next = prediction(to, toSequence);
      if ((previous?.scheduleRelationship ?? 0) !== 0 || (next?.scheduleRelationship ?? 0) !== 0) continue;
      const arrival = eventTime(next?.arrival?.time);
      if (arrival === undefined) continue;
      const departure = eventTime(previous?.departure?.time)
        ?? (!previous && duration > 0 ? arrival - duration : undefined);
      const dwellEnd = Math.max(arrival, eventTime(next.departure?.time) ?? arrival);
      if (departure === undefined || departure >= arrival || dwellEnd < timestamp || departure > timestamp + horizon) continue;
      legs.push({ ...segment, departure: departure - timestamp, arrival: arrival - timestamp, dwellEnd: dwellEnd - timestamp });
    }
    if (legs.length) trains.set(tripId, { id: tripId, color: scheduled.color, legs });
  }
  return { timestamp, trains: [...trains.values()] };
}

export async function loadBartCorridor({ fetchPage = globalThis.fetch, stationIds = MARKET_STOPS,
  signal = AbortSignal.timeout(20000), now, horizon, warn = console.warn } = {}) {
  async function fetchBytes(url) {
    const response = await fetchPage(new URL(url), { signal });
    if (!response.ok) throw new Error(`BART ${new URL(url).pathname}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  const [staticData, realtime] = await Promise.all([
    fetchBytes(BART_GTFS),
    fetchBytes(BART_TRIP_UPDATES).then(bytes => ({ bytes }), error => ({ error })),
  ]);
  const schedule = parseBartSchedule(staticData, stationIds);
  if (!schedule.segments.length) throw new Error('BART GTFS contains no matching corridor track shapes');
  const { stations, entrances, segments } = schedule;
  try {
    if (realtime.error) throw realtime.error;
    const feed = gtfsRealtime.transit_realtime.FeedMessage.decode(realtime.bytes);
    return { stations, entrances, segments, ...predictedTrains(schedule, feed, { now, horizon }) };
  } catch (error) {
    warn(`Live BART trips unavailable; showing track and stations only (${error.message})`);
    return { stations, entrances, segments, trains: [] };
  }
}
