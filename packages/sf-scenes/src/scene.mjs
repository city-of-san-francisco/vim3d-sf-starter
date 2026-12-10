import { readFile } from 'node:fs/promises';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { createDemLoader } from './dem.mjs';
import { districts, file, readJson } from './files.mjs';
import { executeBridgeTerrain } from './bridge-terrain.mjs';
import { buildLandmarkScene, landmarkScenes } from './landmark-scenes.mjs';
import { districtGraph, executeDistrict, executeTerrain, mapFrame } from './map-graph.mjs';
import { uniqueMeshNames } from './mesh-names.mjs';
import { ps2Sunset } from './ps2-style.mjs';
import { withLiveTiles } from './scene-tiles.mjs';
import { sourceRequest } from './sources.mjs';
import { districtTileCommands, neighborhoodTileCommands, tileBuilders } from './tile-scenes.mjs';
import { cityTerrainExtent } from './terrain-preview.mjs';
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
  const { offline, flat, terraform, fetchTile } = options;
  const bakeLive = Boolean(options.bakeLive ?? options['bake-live'] ?? entry.config?.bakeDataOnLoad) && !offline;
  if (name === neighborhoods) {
    if (bakeLive) throw new Error('--bake-live is not supported for sf-neighborhoods');
    const scene = file(`scenes/${name}.vim3d`);
    const origin = [-122.446, 37.755];
    const style = await readJson(file(`scenes/${name}.style.json`));
    let terrain;
    if (!offline && !flat) {
      try {
        const { bbox, terrain: { zoom, spacingM } } = cityTerrainExtent;
        const { grid } = await createDemLoader(fetchTile)({ bbox, origin, zoom, spacingM });
        terrain = { grid };
      } catch (error) {
        if (fetchTile) throw error;
        console.warn(`${name}: terrain unavailable; generating flat scene (${error.message})`);
      }
    }
    const commands = offline ? [] : neighborhoodTileCommands({ ...cityTerrainExtent, origin, style, terrain });
    return withLiveTiles(await readFile(scene, 'utf8'), commands);
  }

  const { config, graph, target } = entry;
  if (bakeLive && !flat && (config.terrain?.bridgeApproaches || config.terrain?.shoreline)) {
    throw new Error(`--bake-live is not supported with terrain for ${name}; pass --flat`);
  }
  const materials = await readJson(file('materials/catalog.json'));
  let terrain;
  let vectorTerrain;
  if (config.terrain && !offline && !flat) {
    try {
      if (config.terrain.shoreline) {
        const { bbox, zoom, spacingM } = config.terrain;
        const { grid, datumM } = await createDemLoader(fetchTile)({ bbox, origin: config.origin, zoom, spacingM });
        vectorTerrain = { grid: { ...grid, heights: Array.from(grid.heights, height => Math.max(0.02, height + datumM)) } };
      } else {
        const execute = config.terrain.bridgeApproaches ? executeBridgeTerrain : executeTerrain;
        terrain = await execute(graph, materials, {
          config, base: target, exaggeration: 1, terraform, fetchTile, offline: !bakeLive, includeLive: true,
        });
        vectorTerrain = { grid: terrain.ground.descriptor };
      }
    } catch (error) {
      if (fetchTile) throw error;
      console.warn(`${name}: terrain unavailable; generating flat scene (${error.message})`);
    }
  }
  const layers = terrain?.layers ?? [...(await executeDistrict(graph, materials, {
    target, offline: !bakeLive, includeLive: !offline, fetchPage: options.fetchPage,
  }))
    .scenes.values()].flat();
  const meshes = uniqueMeshNames(layers.flatMap(layer => layer.meshes));
  const [w, s, e, n] = mapFrame(config).bounds;
  const width = e - w, depth = n - s, size = Math.max(width, depth);
  const [x, z] = [(e + w) / 2, -(n + s) / 2];
  const camera = {
    name: 'Overview', position: [x + size * 0.08, size * 0.8, z + size * 0.45],
    target: [x, 0, z], zfar: Math.max(1000, Math.ceil(4 * Math.hypot(width, depth))),
    // A near plane in proportion to the district: surfaces a few centimetres apart stay apart from the overview.
    znear: Math.min(2, Math.max(0.1, size / 400)),
    ...config.cameras?.[target],
  };
  if (terrain && !config.terrain.shoreline && !config.terrain.bridgeApproaches) {
    const y = terrain.ground.sampleHeight(camera.target[0], camera.target[2]) ?? 0;
    for (const key of ['position', 'target']) {
      const [x, height, z] = camera[key];
      camera[key] = [x, height + y, z];
    }
  }
  const preset = config.look === 'ps2-sunset' ? ps2Sunset : undefined;
  const world = venueWorld({
    ...config, world: { ...preset?.world, ...config.world, ...config.sceneWorlds?.[target],
      ...(terrain && !config.terrain.bridgeApproaches && { elevationM: terrain.datumM }) },
  });
  const { commands, datasets } = offline ? { commands: [], datasets: [] }
    : districtTileCommands(graph, target, config.origin, vectorTerrain);
  const liveCommands = bakeLive ? [] : commands;
  const sources = [...datasets].map(id => {
    const { title, datasetUrl, publisher, license } = sourceRequest(id);
    return { title, datasetUrl, publisher, license };
  });
  return withLiveTiles(serializeScene(config, meshes, camera, sources, {
    assetRoot: '.', commands: worldCommands(world, { ...preset?.lighting, ...config.sceneLighting?.[target] }),
  }, materials), liveCommands);
}

export function checkScene(name, text) {
  const compiled = compileScene({ path: `${name}.vim3d`, text }, { contexts: tileBuilders.contexts() });
  if (compiled.diagnostics) throw new Error(compiled.diagnostics.map(({ message }) => message).join('\n'));
  const frame = evaluateFrame(compiled.value, 0);
  if (frame.diagnostics) throw new Error(frame.diagnostics.map(({ message }) => message).join('\n'));
  return frame.value;
}
