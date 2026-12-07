import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { borders, loadGeoJSON, toSceneCurves } from '@vim3d/geojson';
import { file, liveDistrictForScene, readJson } from './files.mjs';
import { clipSegment } from './geometry.mjs';
import { executeTerrain } from './map-graph.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { cityTerrainExtent, terrainExaggeration } from './terrain-preview.mjs';

export const neighborhoodSource = 'https://data.sfgov.org/resource/j2bu-swwd.geojson';
const sceneDistricts = new Map([
  ['civic-center.vim3d', 'civic-center'],
  ...['alamo-square', 'alamo-square-street', 'alamo-square-hf0'].map(scene => [`${scene}.vim3d`, 'alamo-square']),
]);

export const neighborhoodOptions = {
  'no-neighborhoods': { type: 'boolean' },
  'all-neighborhoods': { type: 'boolean' },
  'neighborhood-url': { type: 'string' },
  'neighborhood-elevation': { type: 'string' },
};

function* clippedBoundary(line, bounds) {
  const [west, south, east, north] = bounds;
  let run = [];
  for (let i = 1; i < line.length; i++) {
    const start = line[i - 1].slice(0, 2);
    const [lon, lat] = start;
    const segment = clipSegment(start, line[i].slice(0, 2), bounds);
    if (run.length && (!segment || lon < west || lon > east || lat < south || lat > north)) {
      yield run;
      run = [];
    }
    if (segment) {
      if (!run.length) run.push(segment[0]);
      run.push(segment[1]);
    }
  }
  if (run.length) yield run;
}

function onGrid([x, z], [minX, minZ, maxX, maxZ]) {
  return [Math.max(minX, Math.min(maxX, x)), 0, Math.max(minZ, Math.min(maxZ, z))];
}

function* cityBoundaryCurves(vertices, district, city, offset) {
  for (const run of clippedBoundary(vertices.map(([x, , z]) => [x, z]), city.bounds)) {
    const curve = [];
    function append(a, b, ground) {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-8) return;
      const points = ground.drapeCurve([onGrid(a, ground.bounds), onGrid(b, ground.bounds)], { offset });
      if (ground === city) {
        for (const endpoint of [points[0], points.at(-1)]) {
          const y = district.sampleHeight(endpoint[0], endpoint[2]);
          if (y !== null) endpoint[1] = y + offset;
        }
      }
      for (let i = curve.length ? 1 : 0; i < points.length; i++) curve.push(points[i]);
    }
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i];
      const inside = clipSegment(a, b, district.bounds);
      if (!inside) {
        append(a, b, city);
        continue;
      }
      const [enter, exit] = inside.map(point => {
        const [x, , z] = onGrid(point, district.bounds);
        return [x, z];
      });
      append(a, enter, city);
      append(enter, exit, district);
      append(exit, b, city);
    }
    if (curve.length >= 2) yield curve;
  }
}

export function terrainBoundaryCommands(vertices, name, ground, offset, color, heightfieldName = groundMeshName) {
  return [...clippedBoundary(vertices.map(([x, , z]) => [x, z]), ground.bounds)].flatMap((run, i) => {
    const id = i ? `${name}-${i + 1}` : name;
    const vertices = run.map(point => onGrid(point, ground.bounds));
    return [
      `node /geo/${id} geo:drape`, `set feature ${JSON.stringify({ kind: 'curve', vertices })}`,
      `set offset ${offset}`, `connect /geo/${heightfieldName}/heightfield /geo/${id}/heightfield`,
      'add geo', `name ${id}`, `connect /geo/${id}/geometry /obj/${id}/geometry`, color,
    ];
  });
}

export async function neighborhoodCommands(scene, options, terrain, { fetchTile } = {}) {
  const path = resolve(scene);
  const name = basename(path);
  if (options['no-neighborhoods'] || path !== fileURLToPath(file(`scenes/${name}`))) return [];

  const district = sceneDistricts.get(name);
  const config = terrain?.config ?? (district ? await readJson(file(`districts/${district}.json`)) : (await liveDistrictForScene(path))?.config);
  if (!config) return [];

  const offset = Number(options['neighborhood-elevation'] ?? (terrain ? 1.2 : 2));
  if (!Number.isFinite(offset)) throw new Error('Invalid neighborhood elevation: expected metres above the map origin');
  const [lon, lat] = config.origin;
  const elevation = config.world.elevationM ?? 0;
  let geo;
  try {
    geo = await loadGeoJSON(options['neighborhood-url'] ?? neighborhoodSource, {
      topology: true, maxPositions: 5000, signal: AbortSignal.timeout(10000),
      async fetch(url, init) {
        const response = await fetch(url, init);
        if (!response.ok) return response;
        const boundaries = borders(await response.json());
        if (options['all-neighborhoods']) return Response.json(boundaries);
        const { type, coordinates } = boundaries;
        return Response.json({ type, coordinates: coordinates.flatMap(line => [...clippedBoundary(line, config.bbox)]) });
      },
    });
  } catch (error) {
    console.warn(`Neighborhood boundaries unavailable: ${error.message}`);
    return [];
  }
  if (!geo) return [];

  const commands = [];
  const ground = terrain?.ground;
  let city;
  if (terrain && options['all-neighborhoods']) {
    try {
      ({ ground: city } = await executeTerrain(null, {}, {
        config: { ...cityTerrainExtent, origin: config.origin }, fetchTile, exaggeration: terrainExaggeration(options),
      }));
    } catch (error) {
      console.warn(`Citywide boundary terrain unavailable; drawing boundaries flat: ${error.message}`);
    }
  }
  const districtOnly = ground && !options['all-neighborhoods'];
  const color = 'diffuse 1 0.025 0.32 1';
  const draw = (vertices, name) => ['begin draw', ...vertices.map(vertex => vertex.join(' ')), 'end', `name ${name}`, color];
  let index = 0;
  for (const { geometry } of toSceneCurves(geo, { lat, lon, elevation }, { elevation: elevation + (city || districtOnly ? 0 : offset) })) {
    const name = `neighborhood-boundary-${++index}`;
    if (city) {
      let part = 0;
      for (const curve of cityBoundaryCurves(geometry.vertices, ground, city, offset)) {
        commands.push(...draw(curve, part++ ? `${name}-${part}` : name));
      }
    } else if (districtOnly) {
      commands.push(...terrainBoundaryCommands(geometry.vertices, name, ground, offset, color, terrain.heightfieldName));
    } else {
      commands.push(...draw(geometry.vertices.map(point => point.map(value => value.toFixed(6))), name));
    }
  }
  return commands;
}
