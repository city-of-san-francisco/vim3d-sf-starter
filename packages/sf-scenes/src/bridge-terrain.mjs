import { createDemLoader } from './dem.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { executeDistrict } from './map-graph.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { surfaceMesh } from './meshes.mjs';
import { terrainGeometry } from './terrain-preview.mjs';

export async function executeBridgeTerrain(graph, materials, { config, base, fetchTile, exaggeration, offline = true, includeLive = false }) {
  const { bridgeApproaches: bbox, zoom, spacingM } = config.terrain;
  const [dem, { scenes }] = await Promise.all([
    createDemLoader(fetchTile)({ bbox, origin: config.origin, zoom, spacingM, exaggeration }),
    executeDistrict(graph, materials, { target: base, offline, includeLive }),
  ]);
  const grid = { ...dem.grid, heights: dem.grid.heights.map(height => height + dem.datumM * exaggeration) };
  const ground = groundSampler(grid);
  const [west, south, east, north] = ground.bounds;
  const margin = 1000;
  const water = surfaceMesh([[
    [west - margin, south - margin], [east + margin, south - margin],
    [east + margin, north + margin], [west - margin, north + margin],
  ]], 0.02);
  const waterColor = config.terrain.waterColor ?? '#416b83';
  const groundColor = config.terrain.groundColor ?? '#849575';
  const waterExtra = config.terrain.waterRoughness !== undefined ? { roughness: config.terrain.waterRoughness } : {};
  const layers = [{ meshes: [
    { name: 'bridge-water', color: waterColor, geometry: water, ...waterExtra },
    { name: groundMeshName, color: groundColor, geometry: terrainGeometry(ground) },
  ] }, ...scenes.get(base)];
  return { ...dem, layers, grid, ground };
}
