import { readFile } from 'node:fs/promises';
import { file } from './files.mjs';
import { executeTerrain, mapFrame } from './map-graph.mjs';
import { uniqueMeshNames } from './mesh-names.mjs';
import { loadDataSf, sourceRequest, sources } from './sources.mjs';
import { serializeObjects } from './vim3d.mjs';
import { nobHill, nobHillMeshes } from './nob-hill.mjs';
import { pennsylvania, pennsylvaniaMeshes } from './pennsylvania.mjs';

export const landmarkScenes = {
  'caltrain-140-pennsylvania': { ...pennsylvania, build: pennsylvaniaMeshes,
    attribution: '# Data source: © OpenStreetMap contributors (ODbL), https://www.openstreetmap.org/copyright' },
  'nob-hill-grace-cathedral': { ...nobHill, build: nobHillMeshes },
};

export async function buildLandmarkScene(name, { offline, flat, fetchPage, fetchTile } = {}) {
  const config = landmarkScenes[name];
  const terrainPromise = offline || flat ? undefined : executeTerrain(null, {}, { config, fetchTile }).catch(error => {
    if (fetchTile || fetchPage) throw error;
    console.warn(`${name}: terrain unavailable; generating flat scene (${error.message})`);
  });
  const [template, terrain] = await Promise.all([readFile(file(`scenes/${name}.vim3d`), 'utf8'), terrainPromise]);
  const frame = mapFrame(config);
  const provenance = new Set(!offline && config.attribution ? [config.attribution] : []);
  async function layer(id, kind, options, query = {}) {
    const { bbox = config.bbox, where } = query;
    if (!offline) {
      const { title, datasetUrl, publisher, license } = sourceRequest(id);
      provenance.add(`# Data source: ${title}, ${publisher}, ${license.id} (${datasetUrl})`);
    }
    const features = offline ? [] : await loadDataSf(id, bbox, { where, fetchPage });
    return { source: sources[id], layer: { kind, ...options }, features };
  }
  const meshes = await config.build(config, frame, { layer, terrain, offline, fetchPage });
  const origin = terrain
    ? [`world origin ${config.origin[1]} ${config.origin[0]} ${terrain.datumM.toFixed(3)}`]
    : [];
  return [template.trimEnd(), ...origin, ...provenance, serializeObjects(uniqueMeshNames(meshes), {}), ''].join('\n');
}
