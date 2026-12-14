import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { BAY_WHEELS_SOURCE } from '@sf-starter/bikeshare';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { bartMarketName, buildBartMarket } from './bart-market.mjs';
import { bayviewRisingTideName, buildBayviewRisingTide } from './bayview-rising-tide.mjs';
import { buildEmbarcaderoFloodSim, embarcaderoFloodSimName } from './flood/embarcadero-sim.mjs';
import { buildMarinaFloodSim, marinaFloodSimName } from './flood/marina-sim.mjs';
import { buildMissionCreekFloodSim, missionCreekFloodSimName } from './flood/mission-creek-sim.mjs';
import { populateCharacters } from './characters/population.mjs';
import { cityDriveBbox, cityDriveName, cityDriveOrigin, cityDriveRoute } from './city-drive-config.mjs';
import { createDemLoader } from './dem.mjs';
import { districts, file, readJson } from './files.mjs';
import { atmosphereHdr, atmosphereLighting, karlLayer, skyFolder } from './golden-hour/index.mjs';
import { executeBridgeTerrain } from './bridge-terrain.mjs';
import { exploreName } from './explore/scenes.mjs';
import { buildLandmarkScene, landmarkScenes } from './landmark-scenes.mjs';
import { districtGraph, executeDistrict, executeTerrain, mapFrame } from './map-graph.mjs';
import { uniqueMeshNames } from './mesh-names.mjs';
import { housingVista } from './permits/vista.mjs';
import { buildPropK, propKDates } from './prop-k.mjs';
import { ps2Matte, ps2Sunset, ps2WorldCommands } from './ps2-style.mjs';
import { withLiveTiles } from './scene-tiles.mjs';
import { buildSeismicScene, seismicSceneName } from './seismic/scene.mjs';
import { sourceRequest } from './sources.mjs';
import { districtTileCommands, neighborhoodTileCommands, tileBuilders } from './tile-scenes.mjs';
import { cityTerrainExtent } from './terrain-preview.mjs';
import { serializeScene } from './vim3d.mjs';
import { venueWorld, worldCommands } from './world.mjs';

const neighborhoods = 'sf-neighborhoods';
const standaloneScenes = {
  'bay-bridge-cable-wave': { origin: [-122.3778765, 37.7981193] },
};

export async function sceneEntries() {
  const entries = new Map([[neighborhoods, {}], [cityDriveName, {}], [exploreName, {}], [bayviewRisingTideName, {}],
    [embarcaderoFloodSimName, {}], [missionCreekFloodSimName, {}], [marinaFloodSimName, {}], [bartMarketName, {}], [seismicSceneName, {}],
    ...Object.entries(propKDates).map(([name, propK]) => [name, { propK }]),
    ...Object.entries(standaloneScenes).map(([name, scene]) => [name, { standalone: true, ...scene }]),
    ...Object.keys(landmarkScenes).map(name => [name, { landmark: true }])]);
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
  if (name === bayviewRisingTideName) return buildBayviewRisingTide(options);
  if (name === embarcaderoFloodSimName) return buildEmbarcaderoFloodSim(options);
  if (name === missionCreekFloodSimName) return buildMissionCreekFloodSim(options);
  if (name === marinaFloodSimName) return buildMarinaFloodSim(options);
  if (name === bartMarketName) return buildBartMarket(options);
  if (name === seismicSceneName) return buildSeismicScene(options);
  if (entry.propK) return buildPropK(entry.propK, options);
  if (entry.standalone) {
    const text = await readFile(file(`scenes/${name}.vim3d`), 'utf8');
    return options.style === 'ps2'
      ? [text.trimEnd(), ...ps2WorldCommands(entry.origin, { haze: false }), ''].join('\n')
      : text;
  }
  if (entry.landmark) return buildLandmarkScene(name, options);
  if (name === exploreName) {
    const { spawn: { x, z } } = cityDriveRoute();
    const world = venueWorld({ origin: cityDriveOrigin, world: { timezone: 'America/Los_Angeles', datetime: '2026-07-25T19:55:00-07:00' } });
    return serializeScene({ name: 'San Francisco — Explore', origin: cityDriveOrigin, bbox: cityDriveBbox }, [],
      { name: 'Explore', position: [x + 60, 120, z + 95], target: [x, 0, z], znear: 0.5, zfar: 40000 },
      ['building-footprints', 'street-centerlines', 'water-bodies'].map(id => {
        const { title, datasetUrl, publisher, license } = sourceRequest(id);
        return { title, datasetUrl, publisher, license };
      }), { commands: ['vim3d 2', ...worldCommands(world, {}),
        '# Open with pnpm run view dist/sf-explore.vim3d --explore to stream the city through the Fly for Fog renderer.'] });
  }
  if (name === cityDriveName) {
    if (options.bakeLive || options['bake-live']) throw new Error(`--bake-live is not supported for ${cityDriveName}`);
    const { spawn: { x, z } } = cityDriveRoute();
    return serializeScene({ name: 'San Francisco — City Drive', origin: cityDriveOrigin, bbox: cityDriveBbox }, [],
      { name: 'City-Drive', position: [x + 60, 90, z + 95], target: [x, 0, z], znear: 0.3, zfar: 1600 },
      ['building-footprints', 'street-centerlines'].map(id => {
        const { title, datasetUrl, publisher, license } = sourceRequest(id);
        return { title, datasetUrl, publisher, license };
      }), { commands: ['vim3d 2', ...ps2WorldCommands(cityDriveOrigin, { haze: false }),
        'view bgcolor 0.64 0.58 0.49', '# Open with pnpm run view dist/sf-city-drive.vim3d --game to stream the city.'] });
  }
  const { offline, flat, terraform, fetchTile } = options;
  const customSunset = entry.config?.look === 'ps2-sunset';
  const ps2 = customSunset || options.style === 'ps2' || entry.config?.look === 'ps2';
  const terrainStreams = !flat && (entry.config?.terrain?.bridgeApproaches || entry.config?.terrain?.shoreline);
  const bakeLive = Boolean(options.bakeLive ?? options['bake-live']
    ?? (entry.config?.bakeDataOnLoad ?? (ps2 && entry.config && !terrainStreams))) && !offline;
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
    const text = await readFile(scene, 'utf8');
    return withLiveTiles(ps2 ? [text.trimEnd(), ...ps2WorldCommands(origin, { haze: false }), ''].join('\n') : text, commands);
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
          offlineSamples: Boolean(offline), fetchPage: options.fetchPage,
        });
        vectorTerrain = { grid: terrain.ground.descriptor };
      }
    } catch (error) {
      if (fetchTile) throw error;
      console.warn(`${name}: terrain unavailable; generating flat scene (${error.message})`);
    }
  }
  const layers = terrain?.layers ?? [...(await executeDistrict(graph, materials, {
    target, offline: !bakeLive, offlineSamples: Boolean(offline), includeLive: !offline, fetchPage: options.fetchPage,
  }))
    .scenes.values()].flat();
  const [w, s, e, n] = mapFrame(config).bounds;
  const width = e - w, depth = n - s, size = Math.max(width, depth);
  const [x, z] = [(e + w) / 2, -(n + s) / 2];
  const camera = {
    name: 'Overview', position: [x + size * 0.08, size * 0.8, z + size * 0.45],
    target: [x, 0, z], zfar: Math.max(1000, Math.ceil(4 * Math.hypot(width, depth))),
    // A near plane in proportion to the district: surfaces a few centimetres apart stay apart from the overview.
    znear: Math.min(2, Math.max(0.1, size / 400)),
    ...config.cameras?.[target],
    ...(ps2 && config.ps2Cameras?.[target]),
  };
  if (terrain && !config.terrain.shoreline && !config.terrain.bridgeApproaches) {
    const y = terrain.ground.sampleHeight(camera.target[0], camera.target[2]) ?? 0;
    for (const key of ['position', 'target']) {
      const [x, height, z] = camera[key];
      camera[key] = [x, height + y, z];
    }
  }
  const preset = customSunset ? ps2Sunset : undefined;
  const world = venueWorld({
    ...config, world: { ...preset?.world, ...config.world, ...config.sceneWorlds?.[target],
      ...(terrain && !config.terrain.bridgeApproaches && { elevationM: terrain.datumM }) },
  });
  const { commands, datasets } = offline ? { commands: [], datasets: [] }
    : districtTileCommands(graph, target, config.origin, vectorTerrain);
  const liveCommands = bakeLive ? [] : commands;
  const visibleLayers = ps2 ? layers.map(layer => ({
    ...layer, meshes: layer.meshes.filter(mesh => !mesh.fixedCharacter),
  })) : layers;
  const crowd = ps2 && !liveCommands.length ? populateCharacters(visibleLayers, {
    ...config.ps2Population,
    seed: options.seed ?? config.seed ?? graph.name,
    sampleHeight: terrain?.ground.sampleHeight,
  }).meshes : [];
  const baseMeshes = visibleLayers.flatMap(layer => layer.meshes);
  // Karl the Fog over the district's terrain, or over flat ground when it is built offline.
  const karl = config.karl && { ...config.karl, ...config.sceneKarl?.[target] };
  const fog = karl ? karlLayer({ world, karl, grid: vectorTerrain?.grid, bounds: [w, s, e, n] }) : [];
  const vista = config.housingVista ? await housingVista(config, camera, terrain, fetchTile) : [];
  const meshes = uniqueMeshNames([...(ps2 && !customSunset ? baseMeshes.map(ps2Matte) : baseMeshes), ...crowd, ...fog, ...vista]);
  // The golden-hour sky: a picture of the atmosphere at this moment, written beside the scene.
  let lighting = { ...preset?.lighting, ...config.lighting, ...config.sceneLighting?.[target] };
  if (lighting.environment?.mode === 'atmosphere') {
    const sky = lighting.environment;
    lighting = atmosphereLighting(name, world, lighting);
    if (options.assets) {
      await mkdir(new URL(`${skyFolder}/`, options.assets), { recursive: true });
      await writeFile(new URL(lighting.environment.asset, options.assets), atmosphereHdr(world, sky));
    }
  }
  const sources = [...datasets].map(id => {
    const { title, datasetUrl, publisher, license } = sourceRequest(id);
    return { title, datasetUrl, publisher, license };
  });
  if (!offline && graph.nodes.some(node => node.type === 'source:gbfs')) {
    const { title, datasetUrl, publisher, license } = BAY_WHEELS_SOURCE;
    sources.push({ title, datasetUrl, publisher, license });
  }
  return withLiveTiles(serializeScene(config, meshes, camera, sources, {
    assetRoot: '.', commands: ps2 && !customSunset ? ps2WorldCommands(config.origin, {
      elevationM: world.elevationM, haze: config.ps2Haze, background: config.ps2Background,
    })
      : worldCommands(world, lighting),
  }, materials), liveCommands);
}

export function checkScene(name, text) {
  const compiled = compileScene({ path: `${name}.vim3d`, text }, { contexts: tileBuilders.contexts() });
  if (compiled.diagnostics) throw new Error(compiled.diagnostics.map(({ message }) => message).join('\n'));
  const frame = evaluateFrame(compiled.value, 0);
  if (frame.diagnostics) throw new Error(frame.diagnostics.map(({ message }) => message).join('\n'));
  return frame.value;
}
