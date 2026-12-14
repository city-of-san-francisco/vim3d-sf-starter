import { createDemLoader } from '../dem.mjs';
import { configGraph, executeDistrict, mapFrame } from '../map-graph.mjs';
import { uniqueMeshNames } from '../mesh-names.mjs';
import { sourceRequest } from '../sources.mjs';
import { placeTerrainLayers } from '../terrain-preview.mjs';
import { serializeScene } from '../vim3d.mjs';
import { venueWorld, worldCommands } from '../world.mjs';
import { cgsCredit, loadSeismicData, seismicSources } from './data.mjs';
import { buildLiquefactionMeshes, buildRetrofitMeshes } from './layers.mjs';

export const seismicSceneName = 'sf-seismic-liquefaction';

const config = {
  name: 'San Francisco — Liquefaction and soft-story retrofits',
  origin: [-122.440, 37.7995],
  bbox: [-122.452, 37.792, -122.428, 37.807],
  heightScale: 1,
  groundColor: '#34444f',
  world: { timezone: 'America/Los_Angeles', datetime: '2026-10-15T13:30:00-07:00', sky: false },
  layers: [
    { kind: 'parks', source: 'rec-park-properties', color: '#546757', maxFeatures: 180 },
    { kind: 'streets', source: 'street-centerlines', color: '#62727b', widthM: 9, maxFeatures: 1600 },
  ],
};

const camera = {
  name: 'Marina-Overview', position: [500, 1640, 1430], target: [0, 0, -30], fovy: 54, znear: 2, zfar: 6000,
  additionalCameras: [
    { name: 'Marina-Plan', position: [0, 2320, 0], target: [0, 0, 0], up: [0, 0, -1], fovy: 44, znear: 2, zfar: 6000 },
    { name: 'Marina-Detail', position: [510, 385, 260], target: [140, 0, -360], fovy: 47, znear: 1, zfar: 6000 },
  ],
};

export async function buildSeismicScene({ offline, flat, fetchPage, fetchTile } = {}) {
  const [base, data, dem] = await Promise.all([
    executeDistrict(configGraph(seismicSceneName, config), {}, { offline, fetchPage }),
    offline ? null : loadSeismicData(config.bbox, { fetchPage }),
    offline || flat ? null : createDemLoader(fetchTile)({ bbox: config.bbox, origin: config.origin, zoom: 15, spacingM: 12 }),
  ]);
  const layers = [...base.scenes.get('district')];
  if (data) {
    const frame = { origin: config.origin, ...mapFrame(config) };
    layers.push({ meshes: buildLiquefactionMeshes(data.hazards, frame) });
    layers.push({ meshes: buildRetrofitMeshes(config, frame, data.buildings, data.stories) });
  }
  const meshes = uniqueMeshNames((dem ? placeTerrainLayers(dem, layers).layers : layers).flatMap(layer => layer.meshes));
  const provenance = data ? [
    ...Object.values(seismicSources),
    ...['building-footprints', ...config.layers.map(layer => layer.source)].map(key => {
      const { title, datasetUrl, publisher, license } = sourceRequest(key);
      return { title, datasetUrl, publisher, license };
    }),
  ] : [];
  const world = venueWorld({ ...config, world: { ...config.world, elevationM: dem?.datumM } });
  return serializeScene(config, meshes, camera, provenance, { commands: [
    'vim3d 2',
    ...worldCommands(world, { sunIntensity: 2, viewTransform: 'standard' }),
    'view bgcolor 0.075 0.12 0.16',
    ...(data ? [
      `# ${cgsCredit}`,
      '# Amber terrain: mapped liquefaction zone; teal buildings: work complete, CFC issued; red: non-compliant.',
      '# Lavender buildings: newly added; pale yellow: other or missing status; gray: no matching published record.',
      '# A planning visualization, not a site-specific assessment or an earthquake simulation.',
    ] : ['# Offline schematic: no live data.']),
  ] });
}
