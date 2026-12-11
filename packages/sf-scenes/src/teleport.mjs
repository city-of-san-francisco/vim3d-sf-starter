import { cityDriveBounds, cityDriveOrigin } from './city-drive-config.mjs';
import { localProjection } from './geometry.mjs';

const projection = localProjection(cityDriveOrigin);
const [minX, minZ, maxX, maxZ] = cityDriveBounds;

export const EAS_ADDRESS_ENDPOINT = 'https://data.sf.gov/resource/3mea-di5p.json';

export function headingToYaw(headingDeg = 0) {
  const rad = (headingDeg * Math.PI) / 180;
  return Math.atan2(Math.sin(rad), -Math.cos(rad));
}

export function inCityDriveBounds(x, z) {
  return Number.isFinite(x) && Number.isFinite(z) && x >= minX && x < maxX && z >= minZ && z < maxZ;
}

export function projectDestination({ lon, lat, headingDeg = 0 }) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  const [x, z] = projection.scene(projection.eastNorth([lon, lat]));
  if (!inCityDriveBounds(x, z)) return null;
  return { x, z, yaw: headingToYaw(headingDeg) };
}

const RAW_NEIGHBORHOODS = [
  { id: 'civic-center', label: 'Civic Center', description: 'Market & 8th St — City Hall', lon: -122.41657, lat: 37.777328, headingDeg: 225, keywords: ['city hall', 'market', 'un plaza', 'spawn', 'start'] },
  { id: 'financial-district', label: 'Financial District', description: 'Montgomery & California St', lon: -122.4014, lat: 37.7915, headingDeg: 0, keywords: ['fidi', 'downtown', 'salesforce', 'transamerica', 'skyline'] },
  { id: 'embarcadero', label: 'Embarcadero', description: 'Ferry Building & waterfront', lon: -122.3935, lat: 37.7955, headingDeg: 325, keywords: ['ferry building', 'waterfront', 'bay', 'piers'] },
  { id: 'soma', label: 'SoMa', description: 'Folsom & 4th St', lon: -122.4005, lat: 37.7785, headingDeg: 45, keywords: ['south of market', 'yerba buena', 'moscone'] },
  { id: 'mission-bay', label: 'Mission Bay', description: '3rd St & Mission Creek', lon: -122.3918, lat: 37.7707, headingDeg: 180, keywords: ['chase center', 'oracle park', 'ucsf'] },
  { id: 'mission-district', label: 'Mission District', description: 'Valencia & 18th St', lon: -122.4216, lat: 37.7618, headingDeg: 180, keywords: ['the mission', 'valencia', 'dolores park', 'mission st'] },
  { id: 'castro', label: 'Castro', description: 'Castro & 18th St', lon: -122.4350, lat: 37.7620, headingDeg: 0, keywords: ['castro theatre', 'upper market'] },
  { id: 'noe-valley', label: 'Noe Valley', description: '24th & Castro St', lon: -122.4316, lat: 37.7516, headingDeg: 90, keywords: ['24th street', 'noe'] },
  { id: 'bernal-heights', label: 'Bernal Heights', description: 'Cortland Ave & Bennington St', lon: -122.4155, lat: 37.7390, headingDeg: 90, keywords: ['bernal', 'cortland'] },
  { id: 'potrero-hill', label: 'Potrero Hill', description: '18th & Connecticut St', lon: -122.3995, lat: 37.7623, headingDeg: 0, keywords: ['potrero', '18th street'] },
  { id: 'dogpatch', label: 'Dogpatch', description: '3rd St & 22nd St', lon: -122.3886, lat: 37.7582, headingDeg: 180, keywords: ['third street', 'crane cove'] },
  { id: 'bayview-hunters-point', label: 'Bayview Hunters Point', description: '3rd St & Palou Ave', lon: -122.3912, lat: 37.7294, headingDeg: 180, keywords: ['bayview', 'hunters point', 'shipyard'] },
  { id: 'alamo-square', label: 'Alamo Square', description: 'Steiner St — Painted Ladies', lon: -122.4330, lat: 37.7763, headingDeg: 0, keywords: ['painted ladies', 'victorians', 'steiner'] },
  { id: 'hayes-valley', label: 'Hayes Valley', description: 'Hayes & Octavia St', lon: -122.4243, lat: 37.7764, headingDeg: 270, keywords: ['hayes', 'patricia green'] },
  { id: 'tenderloin', label: 'Tenderloin', description: 'Eddy & Larkin St', lon: -122.4139, lat: 37.7847, headingDeg: 90, keywords: ['tl', 'larkin'] },
  { id: 'union-square', label: 'Union Square', description: 'Geary & Stockton St', lon: -122.4075, lat: 37.7879, headingDeg: 0, keywords: ['downtown', 'shopping', 'powell'] },
  { id: 'chinatown', label: 'Chinatown', description: 'Grant Ave & Washington St', lon: -122.4066, lat: 37.7941, headingDeg: 0, keywords: ['grant ave', 'stockton'] },
  { id: 'north-beach', label: 'North Beach', description: 'Columbus Ave & Broadway', lon: -122.4091, lat: 37.8005, headingDeg: 325, keywords: ['little italy', 'columbus', 'washington square'] },
  { id: 'telegraph-hill', label: 'Telegraph Hill', description: 'Telegraph Hill Blvd — Coit Tower', lon: -122.4058, lat: 37.8024, headingDeg: 0, keywords: ['coit tower', 'filbert steps'] },
  { id: 'fishermans-wharf', label: "Fisherman's Wharf", description: 'Jefferson & Taylor St', lon: -122.4177, lat: 37.8080, headingDeg: 270, keywords: ['pier 39', 'wharf', 'ghirardelli'] },
  { id: 'russian-hill', label: 'Russian Hill', description: 'Lombard & Hyde St', lon: -122.4194, lat: 37.8019, headingDeg: 90, keywords: ['lombard', 'crooked street', 'hyde'] },
  { id: 'nob-hill', label: 'Nob Hill', description: 'California & Taylor — Grace Cathedral', lon: -122.4133, lat: 37.7919, headingDeg: 270, keywords: ['grace cathedral', 'huntington park', 'fairmont'] },
  { id: 'pacific-heights', label: 'Pacific Heights', description: 'Fillmore & Broadway', lon: -122.4356, lat: 37.7925, headingDeg: 0, keywords: ['pac heights', 'fillmore', 'alta plaza', 'lafayette'] },
  { id: 'japantown', label: 'Japantown', description: 'Post & Buchanan St', lon: -122.4297, lat: 37.7854, headingDeg: 270, keywords: ['j-town', 'peace plaza', 'western addition'] },
  { id: 'marina', label: 'Marina', description: 'Chestnut & Fillmore St', lon: -122.4368, lat: 37.8005, headingDeg: 270, keywords: ['palace of fine arts', 'chestnut', 'crissy field'] },
  { id: 'presidio', label: 'Presidio', description: 'Main Post — Lincoln Blvd', lon: -122.4581, lat: 37.7989, headingDeg: 270, keywords: ['main post', 'tunnel tops', 'golden gate'] },
  { id: 'haight-ashbury', label: 'Haight-Ashbury', description: 'Haight & Ashbury St', lon: -122.4469, lat: 37.7699, headingDeg: 270, keywords: ['the haight', 'upper haight', 'panhandle'] },
  { id: 'twin-peaks', label: 'Twin Peaks', description: 'Twin Peaks Blvd — Summit overlook', lon: -122.4474, lat: 37.7544, headingDeg: 45, keywords: ['christmas tree point', 'overlook', 'hills'] },
  { id: 'golden-gate-park', label: 'Golden Gate Park', description: 'JFK Dr — Music Concourse', lon: -122.4686, lat: 37.7694, headingDeg: 270, keywords: ['ggp', 'de young', 'academy of sciences', 'conservatory'] },
  { id: 'inner-sunset', label: 'Inner Sunset', description: '9th Ave & Irving St', lon: -122.4663, lat: 37.7638, headingDeg: 270, keywords: ['sunset', 'irving', '9th ave'] },
  { id: 'outer-sunset', label: 'Outer Sunset', description: 'Judah St & 43rd Ave', lon: -122.4995, lat: 37.7602, headingDeg: 270, keywords: ['sunset', 'judah', 'noriega', 'taraval'] },
  { id: 'ocean-beach', label: 'Ocean Beach', description: 'Great Highway & Judah St', lon: -122.5105, lat: 37.7594, headingDeg: 0, keywords: ['beach', 'great highway', 'pacific'] },
  { id: 'inner-richmond', label: 'Inner Richmond', description: 'Clement St & 6th Ave', lon: -122.4648, lat: 37.7829, headingDeg: 270, keywords: ['richmond', 'clement', 'geary'] },
  { id: 'outer-richmond', label: 'Outer Richmond', description: 'Geary Blvd & 34th Ave', lon: -122.4945, lat: 37.7805, headingDeg: 270, keywords: ['richmond', 'balboa', 'geary'] },
  { id: 'lands-end', label: 'Lands End & Sutro Baths', description: 'Point Lobos Ave overlook', lon: -122.5117, lat: 37.7802, headingDeg: 0, keywords: ['sutro baths', 'cliff house', 'point lobos'] },
  { id: 'west-portal', label: 'West Portal', description: 'West Portal Ave & Ulloa St', lon: -122.4661, lat: 37.7405, headingDeg: 225, keywords: ['portal', 'st francis wood'] },
  { id: 'glen-park', label: 'Glen Park', description: 'Diamond & Bosworth St', lon: -122.4337, lat: 37.7341, headingDeg: 0, keywords: ['glen canyon', 'bart'] },
  { id: 'excelsior', label: 'Excelsior', description: 'Mission St & Geneva Ave', lon: -122.4330, lat: 37.7244, headingDeg: 45, keywords: ['mclaren park', 'geneva'] },
  { id: 'treasure-island', label: 'Treasure Island', description: 'Avenue of the Palms', lon: -122.3707, lat: 37.8235, headingDeg: 225, keywords: ['ti', 'yerba buena island', 'bay bridge'] },
];

export const SF_NEIGHBORHOODS = Object.freeze(
  RAW_NEIGHBORHOODS.map(item => Object.freeze({
    ...item,
    group: 'neighborhoods',
    scene: Object.freeze(projectDestination(item)),
  })),
);

const DIRECTION_EXPANSIONS = Object.freeze({
  N: 'NORTH',
  S: 'SOUTH',
  E: 'EAST',
  W: 'WEST',
});

const STREET_TYPES = new Set([
  'ST', 'STREET', 'AVE', 'AVENUE', 'BLVD', 'BOULEVARD', 'DR', 'DRIVE',
  'RD', 'ROAD', 'LN', 'LANE', 'CT', 'COURT', 'PL', 'PLACE', 'WAY',
  'TER', 'TERRACE', 'PKWY', 'CIR', 'HWY',
]);

function sanitizeSoqlPrefix(query) {
  return String(query ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAddressQuery(query) {
  const cleaned = sanitizeSoqlPrefix(query);
  const match = cleaned.match(/^(\d+)\s+(.+)$/);
  if (!match) return null;
  const [, houseNumber, rawStreet] = match;
  const tokens = rawStreet.split(' ').filter(Boolean);
  if (!tokens.length) return null;
  if (tokens.length > 1 && DIRECTION_EXPANSIONS[tokens[0]]) {
    tokens[0] = DIRECTION_EXPANSIONS[tokens[0]];
  }
  if (tokens.length > 1 && STREET_TYPES.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  const streetPrefix = tokens.join(' ').trim();
  if (!streetPrefix) return null;
  return { houseNumber, streetPrefix };
}

export function looksLikeAddressQuery(query) {
  const cleaned = sanitizeSoqlPrefix(query);
  return cleaned.length >= 3 && parseAddressQuery(cleaned) !== null;
}

/**
 * Live SF address geocoder backed by DataSF Enterprise Addressing System (3mea-di5p).
 * Implements the TeleportSearchProvider contract so additional geocoders can be plugged in.
 */
export function createDataSfAddressProvider({
  fetchImpl = null,
  endpoint = EAS_ADDRESS_ENDPOINT,
  limit = 6,
} = {}) {
  const fetcher = fetchImpl ?? (typeof globalThis.fetch === 'function' ? (...args) => globalThis.fetch(...args) : null);
  return {
    id: 'datasf-eas-addresses',
    label: 'San Francisco Addresses',
    minQueryLength: 3,
    matches: looksLikeAddressQuery,
    async search(query, signal) {
      if (typeof fetcher !== 'function') return [];
      const parsed = parseAddressQuery(query);
      if (!parsed) return [];
      const { houseNumber, streetPrefix } = parsed;
      const url = new URL(endpoint);
      url.searchParams.set('$select', 'address,latitude,longitude');
      url.searchParams.set('$q', `${houseNumber} ${streetPrefix}`);
      url.searchParams.set('$where', `address_number='${houseNumber}' AND starts_with(upper(street_name),'${streetPrefix}')`);
      url.searchParams.set('$limit', String(limit));
      const response = await fetcher(url, { signal });
      if (!response.ok) return [];
      const rows = await response.json();
      if (!Array.isArray(rows)) return [];
      const seen = new Set();
      const destinations = [];
      for (const row of rows) {
        const label = typeof row?.address === 'string' ? row.address.trim() : '';
        const lon = Number(row?.longitude);
        const lat = Number(row?.latitude);
        if (!label || seen.has(label)) continue;
        const scene = projectDestination({ lon, lat, headingDeg: 0 });
        if (!scene) continue;
        seen.add(label);
        destinations.push({
          id: `address:${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          label,
          description: 'SF Address (DataSF EAS)',
          group: 'addresses',
          keywords: [label, 'address', 'street'],
          lon,
          lat,
          scene,
        });
      }
      return destinations;
    },
  };
}

export async function searchTeleportProviders(providers, query, signal) {
  const active = providers.filter(provider =>
    query.trim().length >= (provider.minQueryLength ?? 2) && (!provider.matches || provider.matches(query)),
  );
  if (!active.length) return [];
  const settled = await Promise.allSettled(active.map(provider => provider.search(query, signal)));
  return settled.flatMap(result => (result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : []));
}
