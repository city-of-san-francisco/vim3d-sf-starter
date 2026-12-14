import { BART_GTFS, BART_TRIP_UPDATES, loadBartCorridor } from '@sf-starter/bart';
import { geometryObject } from './arch/building-base.mjs';
import { facetedBox, mergeMeshes, transformMesh } from './characters/mesh.mjs';
import { buildLayers } from './layers.mjs';
import { mapFrame } from './map-graph.mjs';
import { buildShoreline } from './map-features.mjs';
import { uniqueMeshNames } from './mesh-names.mjs';
import { ps2Matte, ps2WorldCommands } from './ps2-style.mjs';
import { loadDataSf, sourceRequest, sources } from './sources.mjs';
import { serializeScene } from './vim3d.mjs';

export const bartMarketName = 'bart-market-street';
const config = {
  name: 'BART — Market Street & Transbay Tube',
  origin: [-122.367, 37.794],
  bbox: [-122.455, 37.742, -122.249, 37.858],
  groundColor: '#122b41',
  heightScale: 0.22,
};
const city = {
  bbox: [-122.42, 37.775, -122.39, 37.801],
  origin: config.origin,
  heightScale: config.heightScale,
};
const census = 'https://tigerweb.geo.census.gov/arcgis/rest/services/Generalized_ACS2025/State_County/MapServer/11/query';
const height = 52;
const horizon = 180;
const trackColor = '#53bbc1';
const markerColor = '#f5dfaa';
const camera = {
  name: 'Transbay', position: [760, 9300, 4100], target: [200, 0, -510], fovy: 44, znear: 10, zfar: 32000,
  additionalCameras: [
    { name: 'Market', position: [-3320, 2350, 1480], target: [-3370, 0, 790], fovy: 48, znear: 5, zfar: 23000 },
    { name: 'Tube', position: [-1800, 4700, 2200], target: [-650, 0, -300], fovy: 47, znear: 5, zfar: 30000 },
  ],
};

const font = {
  A: [14,17,31,17,17], B: [30,17,30,17,30], C: [15,16,16,16,15], D: [30,17,17,17,30],
  E: [31,16,30,16,31], G: [15,16,19,17,15], I: [31,4,4,4,31],
  K: [17,18,28,18,17], L: [16,16,16,16,31], M: [17,27,21,17,17], N: [17,25,21,19,17],
  O: [14,17,17,17,14], P: [30,17,30,16,16], R: [30,17,30,18,17], S: [15,16,14,1,30],
  T: [31,4,4,4,4], U: [17,17,17,17,14], V: [17,17,17,10,4], W: [17,17,21,27,17],
  Y: [17,10,4,4,4],
};
const stationLabels = { CIVC: 'CIVIC CENTER', POWL: 'POWELL', MONT: 'MONTGOMERY', EMBR: 'EMBARCADERO', WOAK: 'WEST OAKLAND' };
const box = (size, translate, chamfer = 0) => transformMesh(facetedBox(...size, { chamfer }), { translate });
const lit = (name, geometry, color, strength = 0.3) =>
  ({ ...geometryObject(name, geometry, color), emission: { strength } });
const num = value => Number(value.toFixed(5));

function label(name, text, x, z, size, color) {
  const positions = [], indices = [];
  [...text].forEach((letter, i) => font[letter]?.forEach((row, j) => {
    for (let bit = 0; bit < 5; bit++) {
      if (!(row & (16 >> bit))) continue;
      const left = x + (i * 6 + bit) * size, top = z + j * size, end = positions.length / 3;
      positions.push(left, height + 3, top, left, height + 3, top + size,
        left + size, height + 3, top + size, left + size, height + 3, top);
      indices.push(end, end + 1, end + 2, end, end + 2, end + 3);
    }
  }));
  return lit(name, { primitive: 'mesh', positions, indices }, color, 0.66);
}

function lanes(coordinates, project) {
  const raw = coordinates.map(project);
  return raw.map(([x, z], i) => {
    const [ax, az] = raw[Math.max(0, i - 1)], [bx, bz] = raw[Math.min(raw.length - 1, i + 1)];
    const d = Math.hypot(bx - ax, bz - az) || 1;
    return [x - (bz - az) * 14 / d, z + (bx - ax) * 14 / d];
  });
}

function rail(name, path) {
  const pieces = path.slice(1).map(([x, z], i) => {
    const [a, b] = path[i], dx = x - a, dz = z - b;
    return transformMesh(facetedBox(9, 2, Math.hypot(dx, dz) + 7), {
      translate: [(x + a) / 2, height, (z + b) / 2], rotate: [0, Math.atan2(dx, dz) * 180 / Math.PI, 0],
    });
  });
  return lit(name, mergeMeshes(pieces), trackColor);
}

function trainMotion(root, leg, path) {
  const durations = [0], headings = [];
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i], [a, b] = path[i - 1];
    durations.push(durations.at(-1) + Math.hypot(x - a, z - b));
    const yaw = Math.atan2(x - a, z - b) * 180 / Math.PI;
    const previous = headings.at(-1) ?? yaw;
    headings.push(previous + ((yaw - previous + 540) % 360) - 180);
  }
  const { departure, arrival, dwellEnd } = leg;
  const times = durations.map(d => num(departure + (arrival - departure) * d / durations.at(-1)));
  const expr = (axis, terms) => `expr /obj/${root}/${axis} "${terms.join(' + ')}"`;
  return [
    ...['tx', 'tz'].map((axis, j) => expr(axis, [num(path[0][j]), ...path.slice(1).flatMap((point, i) => {
      const a = times[i], b = times[i + 1], delta = num(point[j] - path[i][j]);
      if (!delta) return [];
      return [`(${delta}) * fit($T, ${a}, ${Math.max(num(a + 0.00001), b)}, 0, 1)`];
    })])),
    expr('ry', [num(headings[0]), ...headings.slice(1).flatMap((angle, i) => {
      const change = num(angle - headings[i]);
      return change ? [`(${change}) * smoothstep(${num(times[i + 1] - 0.4)}, ${num(times[i + 1] + 0.4)}, $T)`] : [];
    })]),
    expr('ty', [height + 5, `-5000 * (1 - fit($T, ${departure - 0.15}, ${departure}, 0, 1) * (1 - fit($T, ${Math.min(dwellEnd, horizon)}, ${Math.min(dwellEnd, horizon) + 0.15}, 0, 1)))`]),
  ];
}

function transitMeshes(snapshot, project) {
  const meshes = [], animation = [], tracks = new Set();
  for (const { coordinates, from, to } of snapshot.segments) {
    const name = `rail-${from.toLowerCase()}-${to.toLowerCase()}`;
    if (tracks.has(name)) continue;
    tracks.add(name);
    meshes.push(rail(name, lanes(coordinates, project)));
  }
  for (const { id, coordinate } of snapshot.entrances) {
    const [x, z] = project(coordinate);
    meshes.push(lit(`ent-${id.toLowerCase()}`, box([5, 4, 5], [x, 2, z]), '#78d4b9', 0.5));
  }
  for (const { id, name, coordinate } of snapshot.stations) {
    const [x, z] = project(coordinate), key = id.toLowerCase();
    meshes.push(lit(key, box([62, 9, 62], [x, height, z], 0.4), '#17313c'));
    meshes.push(lit(`${key}-cap`, box([38, 6, 38], [x, height + 5, z], 0.4), markerColor, 0.35));
    const text = stationLabels[id] ?? name.toUpperCase();
    meshes.push(label(`${key}-sign`, text, x + 65, z + 82, 9, markerColor));
  }
  if (snapshot.stations.length) {
    meshes.push(label('bay-sign', 'TRANSBAY TUBE', -1020, -565, 18, '#91aebd'));
    meshes.push(label('market-sign', 'MARKET STREET', -4680, 360, 9, '#91aebd'));
  }
  for (const [i, { color, legs }] of snapshot.trains.entries()) {
    for (const [j, leg] of legs.entries()) {
      const root = `tr-${i + 1}-${j + 1}`;
      const cars = [-56, 0, 56];
      const parts = [
        lit(`${root}-body`, mergeMeshes(cars.map(z => box([18, 13, 52], [0, 5, z], 0.2))), '#d8e6e6'),
        lit(`${root}-glass`, mergeMeshes(cars.map(z => box([18.5, 4, 43], [0, 7, z], 0.2))), '#243f58'),
        lit(`${root}-line`, mergeMeshes(cars.map(z => box([15, 4, 45], [0, 12, z], 0.2))), color, 0.75),
      ];
      meshes.push(...parts);
      animation.push('add null', `name ${root}`, ...parts.map(part => `parent /obj/${part.name} /obj/${root}`),
        ...trainMotion(root, leg, lanes(leg.coordinates, project)));
    }
  }
  return { meshes, animation };
}

async function shoreline(fetchPage) {
  const url = new URL(census);
  const params = { where: "GEOID IN ('06075','06001')", geometry: config.bbox.join(','), geometryType: 'esriGeometryEnvelope',
    inSR: '4326', outSR: '4326', outFields: 'GEOID', maxAllowableOffset: '0.00008', f: 'geojson' };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetchPage(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Bay shoreline: HTTP ${response.status}`);
  const { features } = await response.json();
  if (!features?.some(feature => feature.geometry)) throw new Error('Bay shoreline: missing land polygons');
  return { id: 'land', source: { id: 'GEOID' }, features };
}

export async function buildBartMarket({ offline, fetchPage = globalThis.fetch, loadCorridor = loadBartCorridor } = {}) {
  const frame = mapFrame(config), { projection, bounds } = frame;
  const project = point => projection.scene(projection.eastNorth(point));
  const ground = buildLayers(config, projection, bounds, [], {}, undefined, { groundElevationM: -1 });
  const empty = { stations: [], entrances: [], segments: [], trains: [] };
  const [snapshot, land, footprints] = offline ? [empty, null, []] : await Promise.all([
    loadCorridor({ fetchPage, horizon }),
    shoreline(fetchPage),
    loadDataSf('building-footprints', city.bbox, { fetchPage, maxFeatures: 2800 }),
  ]);
  const cityFrame = mapFrame(city);
  const buildings = buildLayers(city, cityFrame.projection, cityFrame.bounds, [{
    layer: { kind: 'buildings', source: 'building-footprints', color: '#4c6673', fallbackHeightM: 15 },
    source: sources['building-footprints'], features: footprints,
  }], {}, undefined, { ground: false });
  const { meshes, animation } = transitMeshes(snapshot, project);
  const basemap = [...ground, ...(land ? buildShoreline(land, { ...frame, origin: config.origin }, { colors: ['#304c53'] }) : []),
    ...buildings].map(ps2Matte);
  const provenance = offline ? [] : [
    { title: 'BART GTFS', datasetUrl: BART_GTFS },
    { title: 'BART GTFS-Realtime Trip Updates', datasetUrl: BART_TRIP_UPDATES },
    { title: 'US Census TIGERweb, Counties 500K', datasetUrl: census },
    sourceRequest('building-footprints'),
  ];
  const snapshotNote = snapshot.timestamp ? `# BART departure snapshot: ${new Date(snapshot.timestamp * 1000).toISOString()} (not GPS)`
    : '# No realtime train positions in this build.';
  const commands = [...ps2WorldCommands(config.origin, { haze: false, background: [0.055, 0.093, 0.14] }),
    'world datetime 2026-06-20T13:00:00-07:00', 'ao off', snapshotNote];
  const scene = serializeScene(config, uniqueMeshNames([...basemap, ...meshes]), camera, provenance, { commands });
  return [scene, ...animation, ''].join('\n');
}
