import { createDemLoader } from './dem.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { executeDistrict } from './map-graph.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { surfaceMesh } from './meshes.mjs';
import { terrainGeometry } from './terrain-preview.mjs';

export async function executeBridgeTerrain(graph, materials, { config, base, fetchTile, exaggeration }) {
  const { bridgeApproaches: bbox, zoom, spacingM } = config.terrain;
  const [dem, { scenes }] = await Promise.all([
    createDemLoader(fetchTile)({ bbox, origin: config.origin, zoom, spacingM, exaggeration }),
    executeDistrict(graph, materials, { target: base, offline: true }),
  ]);
  const grid = { ...dem.grid, heights: dem.grid.heights.map(height => height + dem.datumM * exaggeration) };
  const ground = groundSampler(grid);
  const [west, south, east, north] = ground.bounds;
  const margin = 1000;
  const water = surfaceMesh([[
    [west - margin, south - margin], [east + margin, south - margin],
    [east + margin, north + margin], [west - margin, north + margin],
  ]], 0.02);
  const layers = [{ meshes: [
    { name: 'bridge-water', color: '#416b83', geometry: water },
    { name: groundMeshName, color: '#849575', geometry: terrainGeometry(ground) },
  ] }, ...scenes.get(base)];
  return { ...dem, layers, grid, ground };
}
