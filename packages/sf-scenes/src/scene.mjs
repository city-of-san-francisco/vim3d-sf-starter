import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { cityNeighborhoodCommands } from './city-neighborhoods.mjs';
import { buildLandmarkScene, landmarkScenes } from './landmark-scenes.mjs';
import { districts, file, readJson } from './files.mjs';
import { executeBridgeTerrain } from './bridge-terrain.mjs';
import { districtGraph, executeDistrict, executeTerrain, mapFrame } from './map-graph.mjs';
import { uniqueMeshNames } from './mesh-names.mjs';
import { sourceRequest } from './sources.mjs';
import { serializeScene } from './vim3d.mjs';
import { venueWorld, worldCommands } from './world.mjs';

const neighborhoods = 'sf-neighborhoods';

export async function sceneEntries() {
  const entries = new Map([[neighborhoods, {}], ...Object.keys(landmarkScenes).map(name => [name, { landmark: true }])]);
  for (const { name, config } of await districts([], { includeLive: true })) {
    const graph = await districtGraph(name, config);
    for (const { name: target, type } of graph.nodes) {
      if (type !== 'scene:compose') continue;
      const variant = target === 'district' ? name : `${name}-${target.slice('scene-'.length)}`;
      entries.set(variant, { config, graph, target });
    }
  }
  return entries;
}

export async function buildScene(name, entry, options = {}) {
  if (!entry) throw new Error(`Unknown scene: ${name}`);
  if (entry.landmark) return buildLandmarkScene(name, options);
  const { offline, flat, terraform, fetchPage, fetchTile } = options;
  if (name === neighborhoods) {
    const scene = file(`scenes/${name}.vim3d`);
    const commands = offline ? [] : await cityNeighborhoodCommands(fileURLToPath(scene),
      { 'no-terrain': flat }, { fetchPage, fetchTile });
    if (!offline && !commands.length) throw new Error('No neighborhood geometry returned');
    return [await readFile(scene, 'utf8'), ...commands, ''].join('\n');
  }

  const { config, graph, target } = entry;
  const materials = await readJson(file('materials/catalog.json'));
  let terrain;
  if (config.terrain && !offline && !flat) {
    const execute = config.terrain.bridgeApproaches ? executeBridgeTerrain : executeTerrain;
    try {
      terrain = await execute(graph, materials, {
        config, base: target, exaggeration: 1, terraform, fetchPage, fetchTile,
      });
    } catch (error) {
      if (fetchTile || fetchPage) throw error;
      console.warn(`${name}: terrain unavailable; generating flat scene (${error.message})`);
    }
  }
  const layers = terrain?.layers ?? [...(await executeDistrict(graph, materials, { target, offline, fetchPage }))
    .scenes.values()].flat();
  const meshes = uniqueMeshNames(layers.flatMap(layer => layer.meshes));
  const [w, s, e, n] = mapFrame(config).bounds;
  const width = e - w, depth = n - s, size = Math.max(width, depth);
  const [x, z] = [(e + w) / 2, -(n + s) / 2];
  const camera = {
    name: 'Overview', position: [x + size * 0.08, size * 0.8, z + size * 0.45],
    target: [x, 0, z], zfar: Math.max(1000, Math.ceil(4 * Math.hypot(width, depth))),
    ...config.cameras?.[target],
  };
  if (terrain && !config.terrain.shoreline && !config.terrain.bridgeApproaches) {
    const y = terrain.ground.sampleHeight(camera.target[0], camera.target[2]) ?? 0;
    for (const key of ['position', 'target']) {
      const [x, height, z] = camera[key];
      camera[key] = [x, height + y, z];
    }
  }
  const world = venueWorld(terrain && !config.terrain.shoreline && !config.terrain.bridgeApproaches
    ? { ...config, world: { ...config.world, elevationM: terrain.datumM } } : config);
  const sources = offline ? [] : [...new Set(graph.nodes.filter(node => node.type.startsWith('source:datasf'))
    .map(node => node.props.find(prop => prop.name === 'dataset')?.value).filter(Boolean))].map(id => {
      const { title, datasetUrl, publisher, license } = sourceRequest(id);
      return { title, datasetUrl, publisher, license };
    });
  return serializeScene(config, meshes, camera, sources, {
    assetRoot: '.', commands: worldCommands(world, config.sceneLighting?.[target]),
  }, materials);
}

export function checkScene(name, text) {
  const compiled = compileScene({ path: `${name}.vim3d`, text });
  if (compiled.diagnostics) throw new Error(compiled.diagnostics.map(({ message }) => message).join('\n'));
  const frame = evaluateFrame(compiled.value, 0);
  if (frame.diagnostics) throw new Error(frame.diagnostics.map(({ message }) => message).join('\n'));
  return frame.value;
}
