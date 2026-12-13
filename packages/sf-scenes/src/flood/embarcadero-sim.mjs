import { readFile } from 'node:fs/promises';
import materials from '../../materials/catalog.json' with { type: 'json' };
import { createDemLoader } from '../dem.mjs';
import { file } from '../files.mjs';
import { extent, localProjection } from '../geometry.mjs';
import { executeDistrict } from '../map-graph.mjs';
import { groundMeshName, uniqueMeshNames } from '../mesh-names.mjs';
import { ps2WorldCommands } from '../ps2-style.mjs';
import { withLiveTiles } from '../scene-tiles.mjs';
import { loadDataSf, sources } from '../sources.mjs';
import { placeTerrainLayers } from '../terrain-preview.mjs';
import { districtTileCommands } from '../tile-scenes.mjs';
import { serializeObjects } from '../vim3d.mjs';
import { buildInundationBuildings, EMBARCADERO_STAGES } from './inundation.mjs';

export const embarcaderoFloodSimName = 'embarcadero-flood-sim';

export const embarcaderoOrigin = [-122.394747579, 37.794479718];
export const embarcaderoBbox = [-122.401, 37.7898, -122.3895, 37.7992];

// Realistic schematic Embarcadero terrain (MSL metres) for offline builds:
// slopes down from Financial District upland (west/SW, ~6-8 m) across Embarcadero bay-fill (~3 m)
// and seawall (~2.6 m) into San Francisco Bay (east/NE, -6 to -12 m).
const fallbackTerrain = {
  datumM: 0,
  grid: {
    columns: 6,
    rows: 6,
    origin: [-552, -525],
    spacing: [204, 210],
    heights: [
      5.5, 3.6, 2.5, -2.5, -8.0, -11.0,
      6.0, 3.8, 2.8, 1.2, -5.5, -10.0,
      6.5, 4.0, 3.2, 2.6, -2.0, -8.5,
      7.2, 4.6, 3.4, 3.0, 1.6, -5.0,
      8.0, 5.4, 3.8, 3.3, 2.7, -1.5,
      8.5, 6.2, 4.4, 3.6, 3.1, 1.8,
    ],
  },
};

const flatTerrain = {
  ...fallbackTerrain,
  grid: { ...fallbackTerrain.grid, heights: fallbackTerrain.grid.heights.map(() => 2.2) },
};

const node = (name, type, values = {}) => ({
  name,
  type,
  props: Object.entries(values).map(([k, value]) => ({ name: k, value })),
});
const edge = (from, output, to, input) => ({ src: { node: from, port: output }, dst: { node: to, port: input } });

const liveStreamGraph = {
  name: embarcaderoFloodSimName,
  context: 'sf-map',
  nodes: [
    node('footprints', 'source:datasf-live', { dataset: 'building-footprints', bbox: embarcaderoBbox }),
    node('buildings', 'gen:buildings', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      heightScale: 1,
      excludeLandmarks: ['ferry-building'],
      options: { color: '#cfd5dc', fallbackHeightM: 12 },
    }),
    node('landmark-ferry-building', 'landmark:ferry-building', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      heightScale: 1,
      lod: 3,
      options: { kind: 'buildings', fallbackHeightM: 15.2 },
    }),
    node('street-centerlines', 'source:datasf-live', { dataset: 'street-centerlines', bbox: embarcaderoBbox }),
    node('streets', 'geo:roads', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      options: { ribbons: true, widthM: 11, classWidthsM: { 2: 20, 3: 15, 4: 13 }, color: '#586069' },
    }),
    node('street-trees', 'source:datasf-live', { dataset: 'street-trees', bbox: embarcaderoBbox }),
    node('trees', 'geo:trees', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      options: { palmSpecies: true, colors: ['#446c43', '#4e774a', '#58804f'], maxFeatures: 240 },
    }),
    node('district', 'scene:compose'),
  ],
  edges: [
    edge('footprints', 'dataset', 'buildings', 'dataset'),
    edge('buildings', 'layer', 'district', 'layers'),
    edge('footprints', 'dataset', 'landmark-ferry-building', 'dataset'),
    edge('landmark-ferry-building', 'layer', 'district', 'layers'),
    edge('street-centerlines', 'dataset', 'streets', 'dataset'),
    edge('streets', 'layer', 'district', 'layers'),
    edge('street-trees', 'dataset', 'trees', 'dataset'),
    edge('trees', 'layer', 'district', 'layers'),
  ],
};

function embarcaderoFrame() {
  const projection = localProjection(embarcaderoOrigin);
  const [west, south, east, north] = embarcaderoBbox;
  const bounds = extent([[west, south], [west, north], [east, south], [east, north]].map(projection.eastNorth));
  return { origin: embarcaderoOrigin, bbox: embarcaderoBbox, projection, bounds };
}

export async function buildEmbarcaderoFloodSim(options = {}) {
  const { offline, flat, style, fetchTile, fetchPage } = options;
  const bakeLive = !offline && Boolean(options.bakeLive ?? options['bake-live']);
  const source = await readFile(file(`scenes/${embarcaderoFloodSimName}.vim3d`), 'utf8');

  const dem = flat
    ? flatTerrain
    : offline
      ? fallbackTerrain
      : await createDemLoader(fetchTile)({ bbox: embarcaderoBbox, origin: embarcaderoOrigin, zoom: 15, spacingM: 10 })
        .catch(error => {
          if (fetchTile) throw error;
          console.warn(`${embarcaderoFloodSimName}: terrain unavailable; using schematic terrain (${error.message})`);
          return fallbackTerrain;
        });

  const absGrid = {
    ...dem.grid,
    heights: dem.grid.heights.map(height => height + dem.datumM),
  };

  // Base district graph: terrain ground + Embarcadero Plaza + Ferry Building landmark + live roads/trees.
  // When baking live, buildings are classified by real MSL ground elevation via buildInundationBuildings.
  const runtimeNodes = [
    node('terrain', 'geo:ground', { origin: embarcaderoOrigin, bbox: embarcaderoBbox, groundColor: '#7f8780' }),
    node('plaza', 'gen:embarcadero-plaza', { origin: embarcaderoOrigin }),
    node('footprints', 'source:datasf-live', { dataset: 'building-footprints', bbox: embarcaderoBbox }),
    node('landmark-ferry-building', 'landmark:ferry-building', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      heightScale: 1,
      lod: 3,
      options: { kind: 'buildings', fallbackHeightM: 15.2 },
    }),
    node('street-centerlines', 'source:datasf-live', { dataset: 'street-centerlines', bbox: embarcaderoBbox }),
    node('streets', 'geo:roads', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      options: { ribbons: true, widthM: 11, classWidthsM: { 2: 20, 3: 15, 4: 13 }, color: '#586069' },
    }),
    node('street-trees', 'source:datasf-live', { dataset: 'street-trees', bbox: embarcaderoBbox }),
    node('trees', 'geo:trees', {
      origin: embarcaderoOrigin,
      bbox: embarcaderoBbox,
      options: { palmSpecies: true, colors: ['#446c43', '#4e774a', '#58804f'], maxFeatures: 240 },
    }),
    node('district', 'scene:compose'),
  ];
  const runtimeEdges = [
    edge('terrain', 'layer', 'district', 'layers'),
    edge('plaza', 'layer', 'district', 'layers'),
    edge('footprints', 'dataset', 'landmark-ferry-building', 'dataset'),
    edge('landmark-ferry-building', 'layer', 'district', 'layers'),
    edge('street-centerlines', 'dataset', 'streets', 'dataset'),
    edge('streets', 'layer', 'district', 'layers'),
    edge('street-trees', 'dataset', 'trees', 'dataset'),
    edge('trees', 'layer', 'district', 'layers'),
  ];

  const runtime = { name: embarcaderoFloodSimName, context: 'sf-map', nodes: runtimeNodes, edges: runtimeEdges };
  const { scenes } = await executeDistrict(runtime, materials, { offline: !bakeLive, fetchPage });
  const baseLayers = [...scenes.get('district')];

  if (bakeLive) {
    const features = await loadDataSf('building-footprints', embarcaderoBbox, { fetchPage });
    const footprints = { id: 'building-footprints', source: sources['building-footprints'], features };
    const classifiedMeshes = buildInundationBuildings(footprints, embarcaderoFrame(), materials, {
      grid: absGrid,
      datumM: 0,
      stages: EMBARCADERO_STAGES,
      fallbackHeightM: 12,
      excludeLandmarks: ['ferry-building'],
    });
    if (classifiedMeshes.length) {
      baseLayers.push({ name: 'inundation-buildings', meshes: classifiedMeshes });
    }
  }

  const terrain = placeTerrainLayers({ ...dem, grid: absGrid, datumM: 0 }, baseLayers);
  const meshes = uniqueMeshNames(terrain.layers.flatMap(layer => layer.meshes));
  const text = [
    source.trimEnd(),
    ...(style === 'ps2' ? [...ps2WorldCommands(embarcaderoOrigin), 'world sky lighting off'] : []),
    serializeObjects(meshes, materials, { assetRoot: '.' }),
    '',
  ].join('\n');

  if (offline || bakeLive) return text;
  const { commands } = districtTileCommands(liveStreamGraph, 'district', embarcaderoOrigin, {
    grid: meshes.find(({ name }) => name === groundMeshName).geometry.grid,
  });
  return withLiveTiles(text, commands);
}
