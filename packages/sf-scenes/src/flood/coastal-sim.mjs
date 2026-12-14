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

const node = (name, type, values = {}) => ({
  name,
  type,
  props: Object.entries(values).map(([k, value]) => ({ name: k, value })),
});
const edge = (from, output, to, input) => ({ src: { node: from, port: output }, dst: { node: to, port: input } });

function siteFrame(origin, bbox) {
  const projection = localProjection(origin);
  const [west, south, east, north] = bbox;
  const bounds = extent([[west, south], [west, north], [east, south], [east, north]].map(projection.eastNorth));
  return { origin, bbox, projection, bounds };
}

function buildGraphs({
  name,
  origin,
  bbox,
  groundColor = '#7f8780',
  roadOptions = { ribbons: true, widthM: 11, classWidthsM: { 2: 20, 3: 15, 4: 13 }, color: '#586069' },
  treeOptions = { palmSpecies: true, colors: ['#446c43', '#4e774a', '#58804f'], maxFeatures: 280 },
  parks = true,
  vulnerabilityLine = true,
  fallbackHeightM = 12,
  excludeLandmarks,
}) {
  const sharedNodes = [
    ...(parks ? [
      node('rec-parks', 'source:datasf-live', { dataset: 'rec-park-properties', bbox }),
      node('parks', 'geo:parks', { origin, bbox, options: { kind: 'parks', color: '#5a7d52' } }),
    ] : []),
    ...(vulnerabilityLine ? [
      node('slr-108-source', 'source:datasf-live', { dataset: 'slr-108-vulnerability-line', bbox }),
      node('slr-108-line', 'geo:flood-line', {
        origin,
        bbox,
        options: { prefix: 'slr-108-line', color: '#f59e0b', widthM: 4.5, liftM: 0.65 },
      }),
    ] : []),
    node('street-centerlines', 'source:datasf-live', { dataset: 'street-centerlines', bbox }),
    node('streets', 'geo:roads', { origin, bbox, options: roadOptions }),
    node('street-trees', 'source:datasf-live', { dataset: 'street-trees', bbox }),
    node('trees', 'geo:trees', { origin, bbox, options: treeOptions }),
  ];

  const sharedEdges = [
    ...(parks ? [
      edge('rec-parks', 'dataset', 'parks', 'dataset'),
      edge('parks', 'layer', 'district', 'layers'),
    ] : []),
    ...(vulnerabilityLine ? [
      edge('slr-108-source', 'dataset', 'slr-108-line', 'dataset'),
      edge('slr-108-line', 'layer', 'district', 'layers'),
    ] : []),
    edge('street-centerlines', 'dataset', 'streets', 'dataset'),
    edge('streets', 'layer', 'district', 'layers'),
    edge('street-trees', 'dataset', 'trees', 'dataset'),
    edge('trees', 'layer', 'district', 'layers'),
  ];

  const runtime = {
    name,
    context: 'sf-map',
    nodes: [
      node('terrain', 'geo:ground', { origin, bbox, groundColor }),
      ...sharedNodes,
      node('district', 'scene:compose'),
    ],
    edges: [
      edge('terrain', 'layer', 'district', 'layers'),
      ...sharedEdges,
    ],
  };

  const liveStream = {
    name,
    context: 'sf-map',
    nodes: [
      node('footprints', 'source:datasf-live', { dataset: 'building-footprints', bbox }),
      node('buildings', 'gen:buildings', {
        origin,
        bbox,
        heightScale: 1,
        ...(excludeLandmarks ? { excludeLandmarks } : {}),
        options: { color: '#cfd5dc', fallbackHeightM },
      }),
      ...sharedNodes,
      node('district', 'scene:compose'),
    ],
    edges: [
      edge('footprints', 'dataset', 'buildings', 'dataset'),
      edge('buildings', 'layer', 'district', 'layers'),
      ...sharedEdges,
    ],
  };

  return { runtime, liveStream };
}

export async function buildCoastalFloodSim(config, options = {}) {
  const {
    name,
    origin,
    bbox,
    fallbackTerrain,
    flatElevationM = 2.2,
    demZoom = 15,
    demSpacingM = 12,
    stages = EMBARCADERO_STAGES,
    fallbackHeightM = 12,
    excludeLandmarks,
  } = config;
  const { offline, flat, style, fetchTile, fetchPage } = options;
  const bakeLive = !offline && Boolean(options.bakeLive ?? options['bake-live']);
  const source = await readFile(file(`scenes/${name}.vim3d`), 'utf8');

  const flatTerrain = {
    ...fallbackTerrain,
    grid: {
      ...fallbackTerrain.grid,
      heights: fallbackTerrain.grid.heights.map(() => flatElevationM),
    },
  };

  const dem = flat
    ? flatTerrain
    : offline
      ? fallbackTerrain
      : await createDemLoader(fetchTile)({ bbox, origin, zoom: demZoom, spacingM: demSpacingM })
        .catch(error => {
          if (fetchTile) throw error;
          console.warn(`${name}: terrain unavailable; using schematic terrain (${error.message})`);
          return fallbackTerrain;
        });

  const absGrid = {
    ...dem.grid,
    heights: dem.grid.heights.map(height => height + dem.datumM),
  };

  const { runtime, liveStream } = buildGraphs(config);
  const { scenes } = await executeDistrict(runtime, materials, { offline: !bakeLive, fetchPage });
  const baseLayers = [...scenes.get('district')];

  if (bakeLive) {
    const features = await loadDataSf('building-footprints', bbox, { fetchPage });
    const footprints = { id: 'building-footprints', source: sources['building-footprints'], features };
    const classifiedMeshes = buildInundationBuildings(footprints, siteFrame(origin, bbox), materials, {
      grid: absGrid,
      datumM: 0,
      stages,
      fallbackHeightM,
      ...(excludeLandmarks ? { excludeLandmarks } : {}),
    });
    if (classifiedMeshes.length) {
      baseLayers.push({ name: 'inundation-buildings', meshes: classifiedMeshes });
    }
  }

  const terrain = placeTerrainLayers({ ...dem, grid: absGrid, datumM: 0 }, baseLayers);
  const meshes = uniqueMeshNames(terrain.layers.flatMap(layer => layer.meshes));
  const text = [
    source.trimEnd(),
    ...(style === 'ps2' ? [...ps2WorldCommands(origin), 'world sky lighting off'] : []),
    serializeObjects(meshes, materials, { assetRoot: '.' }),
    '',
  ].join('\n');

  if (offline || bakeLive) return text;
  const { commands } = districtTileCommands(liveStream, 'district', origin, {
    grid: meshes.find(({ name: meshName }) => meshName === groundMeshName).geometry.grid,
  });
  return withLiveTiles(text, commands);
}
