export const BAY_WHEELS_GBFS_DISCOVERY = 'https://gbfs.lyft.com/gbfs/2.3/bay/gbfs.json';
export const BAY_WHEELS_GBFS_BASE = 'https://gbfs.lyft.com/gbfs/2.3/bay/en';
export const DEFAULT_MAX_STALE_SECONDS = 24 * 60 * 60;

export const BAY_WHEELS_SOURCE = Object.freeze({
  id: 'bay-wheels-gbfs',
  title: 'Bay Wheels Live Bikeshare Stations (GBFS 2.3)',
  publisher: 'Lyft / Bay Wheels (Metropolitan Transportation Commission)',
  datasetUrl: BAY_WHEELS_GBFS_DISCOVERY,
  license: Object.freeze({
    id: 'GBFS',
    name: 'General Bikeshare Feed Specification (GBFS 2.3)',
    url: 'https://gbfs.org/',
  }),
});

export const STATION_STATES = Object.freeze({
  offline: { label: 'Station offline or not renting', color: '#6e7681' },
  empty: { label: 'Empty station (0 bikes available)', color: '#ff4d3d' },
  low: { label: 'Low bike availability (<20%)', color: '#f59e0b' },
  balanced: { label: 'Balanced availability (20-80%)', color: '#00c4e6' },
  high: { label: 'High availability (>80%)', color: '#34d399' },
  full: { label: 'Dock full (0 open docks)', color: '#a855f7' },
});

export const FLEET_COLORS = Object.freeze({
  classic: '#00c4e6',
  ebike: '#ff2e93',
  docks: '#c8d3e0',
  plinth: '#232a32',
  empty: '#ff4d3d',
  offline: '#6e7681',
  fullCap: '#a855f7',
});

export function gbfsFeedUrls(baseUrl = BAY_WHEELS_GBFS_BASE) {
  const base = String(baseUrl).replace(/\/+$/, '');
  return {
    stationInformation: `${base}/station_information.json`,
    stationStatus: `${base}/station_status.json`,
    systemInformation: `${base}/system_information.json`,
  };
}

const nonNegativeInt = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

const boolFlag = (value, fallback = true) => {
  if (value === undefined || value === null) return fallback;
  return Boolean(Number(value));
};

export function ebikeCount(status = {}) {
  if (Number.isFinite(Number(status.num_ebikes_available))) {
    return nonNegativeInt(status.num_ebikes_available);
  }
  const types = Array.isArray(status.vehicle_types_available) ? status.vehicle_types_available : [];
  return types
    .filter(entry => String(entry?.vehicle_type_id) === '2')
    .reduce((sum, entry) => sum + nonNegativeInt(entry?.count), 0);
}

export function classifyStation({ bikesAvailable, docksAvailable, capacity, isInstalled, isRenting, isStale = false }) {
  if (!isInstalled || !isRenting || isStale) return 'offline';
  if (bikesAvailable <= 0) return 'empty';
  if (docksAvailable <= 0) return 'full';
  const total = Math.max(capacity, bikesAvailable + docksAvailable);
  const ratio = total > 0 ? bikesAvailable / total : 0;
  if (ratio < 0.2) return 'low';
  if (ratio > 0.8) return 'high';
  return 'balanced';
}

function validBbox(bbox) {
  if (!bbox) return null;
  const [west, south, east, north] = bbox;
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)
    || !(west >= -180 && east <= 180 && south >= -90 && north <= 90 && west < east && south < north)) {
    throw new Error('Expected a nonempty WGS84 bounding box [west, south, east, north]');
  }
  return [west, south, east, north];
}

export function joinGbfsStations(stationInfo, stationStatus, {
  bbox,
  maxStations,
  maxStaleSeconds = DEFAULT_MAX_STALE_SECONDS,
} = {}) {
  const bounds = validBbox(bbox);
  const infoList = stationInfo?.data?.stations;
  const statusList = stationStatus?.data?.stations;
  if (!Array.isArray(infoList)) throw new Error('Invalid GBFS station_information payload');
  if (!Array.isArray(statusList)) throw new Error('Invalid GBFS station_status payload');
  const rawFeedUpdated = stationStatus?.last_updated;
  const feedUpdated = rawFeedUpdated !== undefined && rawFeedUpdated !== null && Number.isFinite(Number(rawFeedUpdated))
    ? Number(rawFeedUpdated)
    : null;
  const statusById = new Map(statusList
    .filter(entry => entry && entry.station_id !== undefined && entry.station_id !== null)
    .map(entry => [String(entry.station_id), entry]));

  const joined = [];
  for (const info of infoList) {
    if (!info || info.station_id === undefined || info.station_id === null) continue;
    const stationId = String(info.station_id);
    const lon = Number(info.lon);
    const lat = Number(info.lat);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (bounds && (lon < bounds[0] || lon > bounds[2] || lat < bounds[1] || lat > bounds[3])) continue;

    const status = statusById.get(stationId) ?? {};
    const bikesAvailable = nonNegativeInt(status.num_bikes_available);
    const ebikesAvailable = Math.min(bikesAvailable, ebikeCount(status));
    const classicAvailable = Math.max(0, bikesAvailable - ebikesAvailable);
    const docksAvailable = nonNegativeInt(status.num_docks_available);
    const disabledBikes = nonNegativeInt(status.num_bikes_disabled);
    const disabledDocks = nonNegativeInt(status.num_docks_disabled);
    const reportedCapacity = nonNegativeInt(info.capacity);
    const capacity = Math.max(reportedCapacity, bikesAvailable + docksAvailable);
    const isInstalled = boolFlag(status.is_installed, true);
    const isRenting = boolFlag(status.is_renting, Boolean(statusById.has(stationId)));
    const isReturning = boolFlag(status.is_returning, Boolean(statusById.has(stationId)));
    const rawReported = status.last_reported;
    const lastReported = rawReported !== undefined && rawReported !== null && Number.isFinite(Number(rawReported))
      ? Number(rawReported)
      : null;
    const isStale = Boolean(
      Number.isFinite(maxStaleSeconds) && maxStaleSeconds >= 0 && (
        (lastReported !== null && lastReported <= 0) ||
        (feedUpdated !== null && lastReported !== null && (feedUpdated - lastReported) > maxStaleSeconds)
      ),
    );
    const fillRatio = capacity > 0 ? Math.min(1, bikesAvailable / capacity) : 0;
    const ebikeShare = bikesAvailable > 0 ? ebikesAvailable / bikesAvailable : 0;
    const state = classifyStation({ bikesAvailable, docksAvailable, capacity, isInstalled, isRenting, isStale });

    joined.push({
      stationId,
      name: String(info.name ?? stationId),
      shortName: info.short_name ? String(info.short_name) : null,
      lon,
      lat,
      capacity,
      bikesAvailable,
      ebikesAvailable,
      classicAvailable,
      docksAvailable,
      disabledBikes,
      disabledDocks,
      isInstalled,
      isRenting,
      isReturning,
      isStale,
      isCharging: Boolean(info.is_charging),
      lastReported,
      fillRatio,
      ebikeShare,
      state,
    });
  }

  joined.sort((a, b) => (b.capacity - a.capacity) || a.stationId.localeCompare(b.stationId));
  return Number.isSafeInteger(maxStations) && maxStations > 0 ? joined.slice(0, maxStations) : joined;
}

export function stationsToFeatureCollection(stations, { lastUpdated = null } = {}) {
  return {
    type: 'FeatureCollection',
    properties: { lastUpdated },
    features: stations.map(station => ({
      type: 'Feature',
      id: station.stationId,
      geometry: { type: 'Point', coordinates: [station.lon, station.lat] },
      properties: { ...station },
    })),
  };
}

export function stationBeaconHeights(station, {
  plinthHeightM = 2.4,
  metersPerBike = 4.8,
  metersPerDock = 1.6,
  emptyHeightM = 16,
  offlineHeightM = 9,
  maxBikeStackM = 150,
  maxDockStackM = 60,
} = {}) {
  const classicHeightM = station.classicAvailable > 0
    ? Math.min(maxBikeStackM, Math.max(4, station.classicAvailable * metersPerBike)) : 0;
  const remainingBikeM = Math.max(0, maxBikeStackM - classicHeightM);
  const ebikeHeightM = station.ebikesAvailable > 0
    ? Math.min(remainingBikeM, Math.max(4, station.ebikesAvailable * metersPerBike)) : 0;
  const docksHeightM = station.docksAvailable > 0
    ? Math.min(maxDockStackM, Math.max(3, station.docksAvailable * metersPerDock)) : 0;
  const statusHeightM = station.state === 'offline' ? offlineHeightM
    : station.state === 'empty' ? emptyHeightM : 0;
  return {
    plinthHeightM,
    classicHeightM,
    ebikeHeightM,
    docksHeightM,
    statusHeightM,
    totalHeightM: plinthHeightM + (statusHeightM || (classicHeightM + ebikeHeightM + docksHeightM)),
  };
}

export async function loadGbfsStations({
  baseUrl = BAY_WHEELS_GBFS_BASE,
  bbox,
  maxStations,
  maxStaleSeconds = DEFAULT_MAX_STALE_SECONDS,
  fetchPage = globalThis.fetch,
  signal = AbortSignal.timeout(20000),
} = {}) {
  const urls = gbfsFeedUrls(baseUrl);
  const [infoRes, statusRes] = await Promise.all([
    fetchPage(new URL(urls.stationInformation), { signal }),
    fetchPage(new URL(urls.stationStatus), { signal }),
  ]);
  if (!infoRes.ok) throw new Error(`GBFS station_information: HTTP ${infoRes.status}`);
  if (!statusRes.ok) throw new Error(`GBFS station_status: HTTP ${statusRes.status}`);
  const [infoPayload, statusPayload] = await Promise.all([infoRes.json(), statusRes.json()]);
  const stations = joinGbfsStations(infoPayload, statusPayload, { bbox, maxStations, maxStaleSeconds });
  const lastUpdated = Number.isFinite(Number(statusPayload?.last_updated)) ? Number(statusPayload.last_updated) : null;
  return {
    id: BAY_WHEELS_SOURCE.id,
    source: { ...BAY_WHEELS_SOURCE, id: 'stationId' },
    lastUpdated,
    stations,
    features: stationsToFeatureCollection(stations, { lastUpdated }).features,
  };
}
