import { buildPointColumns } from './point-columns.mjs';

const hour = 3600000;
const cellM = 160;
const categories = ['#31e6df', '#ed8bff', '#ffb05b', '#a2f266', '#d0d9ed'];
const neighborhoods = new Map([['Mission', 'm'], ['Tenderloin', 't'], ['South of Market', 's']]);
const localClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles', dateStyle: 'short', timeStyle: 'medium',
});

function category(name) {
  if (name === 'Street and Sidewalk Cleaning') return 0;
  if (typeof name === 'string' && name.startsWith('Graffiti')) return 1;
  if (name === 'Encampment') return 2;
  if (name === 'Parking Enforcement') return 3;
  return 4;
}

export function build311Clusters({ features }, frame, buildings, { now = new Date() } = {}) {
  const { projection } = frame;
  const wallNow = Date.parse(localClock.format(now).replace(' ', 'T') + 'Z');
  const seen = new Set(), bins = new Map();
  for (const { geometry, properties: row } of features) {
    const area = neighborhoods.get(row?.analysis_neighborhood);
    const id = row?.service_request_id;
    const coordinates = geometry?.coordinates;
    if (!area || !id || seen.has(id) || geometry?.type !== 'Point' || !Array.isArray(coordinates) || coordinates.length < 2
      || !coordinates.slice(0, 2).every(Number.isFinite)) continue;
    if (!['Open', 'Closed'].includes(row.status_description)) continue;
    const requested = Number.isFinite(row.sampleAgeHours) ? wallNow - row.sampleAgeHours * hour
      : Date.parse(row.requested_datetime + 'Z');
    if (!Number.isFinite(requested)) continue;
    seen.add(id);
    const [x, z] = projection.scene(projection.eastNorth(coordinates));
    const col = Math.floor(x / cellM), line = Math.floor(z / cellM);
    const kind = category(row.service_name);
    const age = Math.max(0, (wallNow - requested) / hour);
    const band = row.status_description === 'Closed' ? 0 : age < 24 ? 1 : age < 72 ? 2 : 3;
    const key = [area, col, line, kind, band].join(':');
    const bin = bins.get(key) ?? { area, col, line, kind, band, count: 0, x: 0, z: 0, latest: -Infinity };
    bin.count++;
    bin.x += x;
    bin.z += z;
    bin.latest = Math.max(bin.latest, requested);
    bins.set(key, bin);
  }

  const points = [...bins.values()].map(({ area, col, line, kind, band, count, x, z, latest }) => {
    const slotX = (kind - 2) * 24;
    const slotZ = (band - 1.5) * 24;
    return {
      geometry: { type: 'Point', coordinates: projection.wgs84([
        (x / count + (col + 0.5) * cellM) / 2 + slotX,
        (z / count + (line + 0.5) * cellM) / 2 + slotZ,
      ]) },
      properties: {
        id: `${area}${(col + 100).toString(36)}${(line + 100).toString(36)}${kind}${band}`,
        kind, band, count, phase: (((latest / hour) % 168) + 168) % 168 / 168,
      },
    };
  });
  return buildPointColumns({ features: points, source: { id: 'id' } }, frame, buildings, '311',
    ({ kind, band, count, phase }) => ({
      radius: Math.min(10, 4 + 1.4 * Math.sqrt(count)),
      sides: band ? 6 : 4,
      height: band ? 45 + band * 32 : 17,
      color: categories[kind],
      emission: band ? { strength: 1, pulseHz: 1 / 8, pulsePhase: phase } : 0.32,
    }));
}
