import { prism, shadowTest } from '@sf-starter/solar-shadows';
import { solarPosition } from '@vim3d/core';
import { extent, localProjection } from './geometry.mjs';
import { clipSurfaceMesh, footprintWalls, surfaceMesh } from './meshes.mjs';
import { ps2Matte } from './ps2-style.mjs';
import { loadDataSf, sourceRequest } from './sources.mjs';
import { formatClock, sunEvents, zonedEpoch } from './time-of-day.mjs';
import { serializeScene } from './vim3d.mjs';
import { sceneRings } from './zoning/nodes.mjs';

const origin = [-122.4003, 37.7877];
const timeZone = 'America/Los_Angeles';
const bbox = [-122.419, 37.773, -122.380, 37.804];
const viewBbox = [-122.414, 37.779, -122.390, 37.796];
const projection = localProjection(origin);
const local = point => projection.scene(projection.eastNorth(point));
const box = ([w, s, e, n]) => extent([local([w, s]), local([w, n]), local([e, s]), local([e, n])]);
const frame = { projection, sceneBox: box(bbox) };
const viewBox = box(viewBbox);
const receiverSize = 5;
const duration = 18;
const buildingCap = 12000;
const parkColors = ['#77b84c', '#18234f'];
const osmLookup = 'https://nominatim.openstreetmap.org/lookup?osm_ids=R8524888,W28842443&format=jsonv2&polygon_geojson=1';
const parks = [
  { name: 'Salesforce-Park', osm: ['relation', 8524888], y: 21.3 },
  { name: 'Yerba-Buena', osm: ['way', 28842443], y: 0.2 },
  { name: 'Union-Square', y: 0.2 },
];
export const propKDates = {
  'prop-k-park-shadows': '2026-03-20',
  'prop-k-park-shadows-summer': '2026-06-21',
  'prop-k-park-shadows-fall': '2026-09-22',
  'prop-k-park-shadows-winter': '2026-12-21',
};

export function solarSweep(date) {
  const [lon, lat] = origin;
  const { sunrise, sunset } = sunEvents(date, { lat, lon }, timeZone);
  const start = sunrise + 60, end = sunset - 60;
  if (!(end > start)) throw new Error(`No Prop K daylight window for ${date}`);
  const intervals = Math.ceil((end - start) / 15);
  return Array.from({ length: intervals + 1 }, (_, i) => {
    const minutes = start + (end - start) * i / intervals;
    return { minutes, ...solarPosition(zonedEpoch(date, minutes, timeZone), lat, lon) };
  });
}

async function loadParks(fetchPage) {
  const [osm, city] = await Promise.all([
    fetchPage(osmLookup, {
      headers: { 'user-agent': 'vim3d-sf-starter (https://github.com/city-of-san-francisco/vim3d-sf-starter)' },
      signal: AbortSignal.timeout(20000),
    }).then(response => {
      if (!response.ok) throw new Error(`OpenStreetMap parks: HTTP ${response.status}`);
      return response.json();
    }),
    loadDataSf('rec-park-properties', viewBbox, { where: "property_name = 'Union Square'", fetchPage }),
  ]);
  return parks.map(park => {
    const features = park.osm ? osm.filter(row => row.osm_type === park.osm[0] && row.osm_id === park.osm[1])
      .map(row => ({ geometry: row.geojson })) : city;
    const parts = features.flatMap(feature => sceneRings(feature, frame));
    if (!parts.length) throw new Error(`Missing polygon for ${park.name}`);
    return { ...park, parts };
  });
}

function buildingParts(features) {
  return features.flatMap(({ geometry, properties }, i) => {
    const height = Number(properties.hgt_median_m);
    if (!Number.isFinite(height) || height < 1) return [];
    return sceneRings({ geometry }, frame).map((rings, j) => ({
      ...prism(rings, 0, height), name: `b-${i + 1}-${j + 1}`,
    }));
  });
}

function districtMeshes(buildings) {
  const [west, south, east, north] = viewBox;
  const ground = surfaceMesh([[[west, south], [east, south], [east, north], [west, north]]], -0.15);
  return [{ name: 'ground', geometry: ground, color: '#26313e' }, ...buildings.flatMap(building => {
    const { name, rings, base, top, bounds: [a, b, c, d] } = building;
    if (c < west || east < a || d < south || north < b) return [];
    const color = top > 90 ? '#62788b' : top > 36 ? '#4a6074' : '#425368';
    const geometry = rings.length === 1 ? { primitive: 'extrude', footprint: rings[0], height: top - base, base }
      : footprintWalls(rings, base, top - base);
    return [{ name, geometry, color }, ...(rings.length === 1 ? []
      : [{ name: `${name}-roof`, geometry: surfaceMesh(rings, top), color }])];
  })].map(ps2Matte);
}

function cellsFor(surface) {
  const points = Array.from({ length: surface.positions.length / 3 }, (_, i) =>
    [surface.positions[i * 3], surface.positions[i * 3 + 2]]);
  const bounds = extent(points);
  const cells = [];
  const size = receiverSize;
  for (let z = Math.floor(bounds[1] / size) * size; z < bounds[3]; z += size) {
    for (let x = Math.floor(bounds[0] / size) * size; x < bounds[2]; x += size) {
      const geometry = clipSurfaceMesh(surface, surface.positions[1], [x, z, x + size, z + size]);
      if (!geometry) continue;
      const { indices, positions } = geometry;
      let best = 0, point, area = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = indices.slice(i, i + 3).map(index => [positions[3 * index], positions[3 * index + 2]]);
        const triangleArea = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
        area += triangleArea;
        if (triangleArea <= best) continue;
        best = triangleArea;
        point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
      }
      if (point) cells.push({ point, area, geometry });
    }
  }
  return { bounds, cells };
}

function mergeGeometry(target, { positions, indices }) {
  const offset = target.positions.length / 3;
  for (const coordinate of positions) target.positions.push(coordinate);
  for (const index of indices) target.indices.push(offset + index);
}

function ramp(name, stops) {
  return [`node /ch/${name} ch:ramp`, `set stops ${JSON.stringify(stops)}`];
}

const phase = `modulo($T, ${duration}) / ${duration}`;
const channel = name => `chramp('/ch/${name}', ${phase})`;
const intervalPosition = (i, count) => i / (count - 1);

function parkObjects(park, buildings, samples) {
  const { name, y, parts } = park;
  const groups = new Map(), meshes = [], commands = [];
  let total = 0, shaded = 0;
  for (const [i, rings] of parts.entries()) {
    const surface = surfaceMesh(rings, y);
    if (y > 1) meshes.push(ps2Matte({ name: `deck-${i + 1}`, geometry: footprintWalls([rings[0]], 0, y), color: '#586b76' }));
    const { bounds, cells } = cellsFor(surface);
    const insideBuilding = shadowTest(buildings.filter(building => building.base <= y), [0, 1, 0], y, bounds);
    const tests = samples.map(({ direction }) => shadowTest(buildings, direction, y, bounds));
    for (const cell of cells) {
      if (insideBuilding(cell.point)) continue;
      const states = tests.map(test => Number(test(cell.point)));
      const count = states.length - 1;
      total += cell.area * count;
      shaded += cell.area * states.reduce((sum, state, j) => sum + state * (j === 0 || j === count ? 0.5 : 1), 0);
      const signature = states.join('');
      if (!groups.has(signature)) groups.set(signature, { primitive: 'mesh', positions: [], indices: [] });
      mergeGeometry(groups.get(signature), cell.geometry);
    }
  }
  let i = 0;
  for (const [signature, geometry] of groups) {
    const id = `${name}-s${++i}`;
    const states = [...signature].map(Number);
    meshes.push(ps2Matte({ name: id, geometry, color: parkColors[states[0]] }));
    const stops = [{ pos: 0, value: states[0], interp: 'constant' }];
    for (const [j, state] of states.entries()) {
      if (j && state !== states[j - 1]) {
        stops.push({ pos: intervalPosition(j - 0.5, states.length), value: state, interp: 'constant' });
      }
    }
    if (stops.length > 1) {
      commands.push(...ramp(id, stops));
      for (const [j, component] of ['r', 'g', 'b'].entries()) {
        const [lit, shade] = parkColors.map(color => parseInt(color.slice(2 * j + 1, 2 * j + 3), 16) / 255);
        commands.push(`expr /obj/${id}/diff${component} "lerp(${lit}, ${shade}, ${channel(id)})"`);
      }
    }
  }
  return { meshes, commands, shadowLoad: total ? (100 * shaded / total).toFixed(1) : null };
}

function sunCommands(samples) {
  const track = key => samples.map((sample, i) => ({ pos: intervalPosition(i, samples.length), value: sample[key] }));
  return [
    ...ramp('azimuth', track('azimuth')), ...ramp('elevation', track('elevation')),
    'add light', 'name sun', 'light directional', 'diffuse 1 0.85 0.66 1', 'light intensity 1.1',
    `expr /obj/sun/rx "-${channel('elevation')}"`,
    `expr /obj/sun/ry "180 - ${channel('azimuth')}"`,
  ];
}

const citySource = id => {
  const { title, datasetUrl, publisher, license } = sourceRequest(id);
  return { title, datasetUrl, publisher, license };
};

const closeCamera = (name, coordinate, height, y) => {
  const [x, z] = local(coordinate);
  return { name, position: [x, y + height, z + height * 0.12], target: [x, y, z], fovy: 42, znear: 5, zfar: 5000 };
};

export async function buildPropK(date, { offline, fetchPage = globalThis.fetch } = {}) {
  const samples = solarSweep(date);
  const first = formatClock(samples[0].minutes), last = formatClock(samples.at(-1).minutes);
  const [rows, parkFeatures] = offline ? [[], []] : await Promise.all([
    loadDataSf('building-footprints', bbox, {
      where: 'hgt_median_m::number >= 1', maxFeatures: buildingCap, pageSize: 3000,
      signal: AbortSignal.timeout(60000), fetchPage,
    }),
    loadParks(fetchPage),
  ]);
  if (!offline && (rows.length === 0 || rows.length >= buildingCap)) {
    throw new Error(`Prop K building query incomplete: ${rows.length} rows`);
  }
  const buildings = buildingParts(rows);
  const mesh = districtMeshes(buildings);
  const parkResults = parkFeatures.map(park => ({ name: park.name, ...parkObjects(park, buildings, samples) }));
  const provenance = [citySource('building-footprints'), citySource('rec-park-properties'), {
    title: 'Salesforce Park and Yerba Buena Gardens boundaries',
    publisher: '© OpenStreetMap contributors',
    datasetUrl: 'https://www.openstreetmap.org/copyright',
    license: { id: 'ODbL', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
  }];
  const camera = {
    ...closeCamera('Overview', [-122.4023, 37.7871], 1160, 0),
    additionalCameras: [
      closeCamera('Salesforce', [-122.39685, 37.78912], 570, 21.3),
      closeCamera('Yerba-Buena', [-122.40232, 37.78474], 320, 0),
      closeCamera('Union-Square', [-122.40749, 37.78795], 310, 0),
    ],
  };
  return [serializeScene({ name: `Prop K park shadows — ${date}`, origin, bbox },
    [...mesh, ...parkResults.flatMap(({ meshes }) => meshes)], camera, provenance, { commands: [
      'vim3d 2', `world origin ${origin[1]} ${origin[0]} 0`, `world timezone ${timeZone}`,
      'world sky off', 'world sun off', 'world environment off', 'view bgcolor 0.025 0.04 0.064', 'view transform standard',
      'add light', 'name fill', 'light hemisphere', 'diffuse 0.78 0.86 1 1', 'light ground 0.24 0.26 0.32', 'light intensity 0.95',
      `# ${date} | ${first} to ${last} Pacific | 18-second sweep | green: sun, indigo: building shadow`,
      ...(offline ? ['# Offline: public geometry omitted.'] : parkResults.map(({ name, shadowLoad }) =>
        shadowLoad === null ? `# ${name}: no exposed park cells.`
          : `# ${name}: ${shadowLoad}% sampled area-time in building shadow on this date (not annual shadow load).`)),
    ] }),
  ...sunCommands(samples), ...parkResults.flatMap(({ commands }) => commands), ''].join('\n');
}
