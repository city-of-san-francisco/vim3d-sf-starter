import { readFile } from 'node:fs/promises';
import materials from '../materials/catalog.json' with { type: 'json' };
import { createDemLoader } from './dem.mjs';
import { file, readJson } from './files.mjs';
import { executeDistrict } from './map-graph.mjs';
import { groundMeshName, uniqueMeshNames } from './mesh-names.mjs';
import { ps2WorldCommands, sunsetSky } from './ps2-style.mjs';
import { withLiveTiles } from './scene-tiles.mjs';
import { placeTerrainLayers } from './terrain-preview.mjs';
import { districtTileCommands } from './tile-scenes.mjs';
import { serializeObjects } from './vim3d.mjs';

export const bayviewRisingTideName = 'bayview-rising-tide';

const origin = [-122.3896, 37.74605];
const bbox = [-122.3965, 37.7405, -122.3825, 37.751];
const fallbackTerrain = {
  datumM: 0,
  grid: { columns: 4, rows: 6, origin: [-610, -550], spacing: [413, 234], heights: [
    8, 4, 5, -4,
    7, 3, 3, -5,
    6, -6, -5, -6,
    9, 3.5, 3.5, -5,
    13, 5, 5, -4,
    17, 8, 6, -4,
  ] },
};
const flatTerrain = {
  ...fallbackTerrain,
  grid: { ...fallbackTerrain.grid, heights: fallbackTerrain.grid.heights.map(() => -0.5) },
};
const node = (name, type, values = {}) => ({
  name, type, props: Object.entries(values).map(([name, value]) => ({ name, value })),
});
const edge = (from, output, to, input) => ({ src: { node: from, port: output }, dst: { node: to, port: input } });
const graph = {
  name: bayviewRisingTideName,
  context: 'sf-map',
  nodes: [
    node('upland-footprints', 'source:datasf-live', { dataset: 'building-footprints', bbox }),
    node('upland-buildings', 'gen:buildings', {
      origin, bbox, heightScale: 1, options: { color: '#d2bba0', fallbackHeightM: 8 },
    }),
    node('street-centerlines', 'source:datasf-live', { dataset: 'street-centerlines', bbox }),
    node('streets', 'geo:roads', {
      origin, bbox, options: { ribbons: true, widthM: 9, classWidthsM: { 2: 14, 3: 12 }, color: '#686a62' },
    }),
    node('district', 'scene:compose'),
  ],
  edges: [
    edge('upland-footprints', 'dataset', 'upland-buildings', 'dataset'),
    edge('upland-buildings', 'layer', 'district', 'layers'),
    edge('street-centerlines', 'dataset', 'streets', 'dataset'),
    edge('streets', 'layer', 'district', 'layers'),
  ],
};

export async function buildBayviewRisingTide(options = {}) {
  const { offline, flat, style, fetchTile, fetchPage } = options;
  const bakeLive = !offline && Boolean(options.bakeLive ?? options['bake-live']);
  const [source, district] = await Promise.all([
    readFile(file(`scenes/${bayviewRisingTideName}.vim3d`), 'utf8'),
    readJson(file('districts/bayview-hunters-point.fbp.json')),
  ]);
  const infrastructure = district.nodes.find(({ name }) => name === 'critical-infrastructure');
  const { facilities } = infrastructure.props.find(({ name }) => name === 'options').value;
  const runtime = {
    ...graph,
    nodes: [...graph.nodes,
      node('terrain', 'geo:ground', { origin, bbox, groundColor: '#827f60' }),
      node('treatment-plant', infrastructure.type, { origin, bbox, options: {
        facilities: facilities.filter(({ id, coordinates: [lon, lat] }) => id.startsWith('sep-')
          && lon > bbox[0] && lon < bbox[2] && lat > bbox[1] && lat < bbox[3]),
        showRiskRings: false,
      } }),
    ],
    edges: [...graph.edges, edge('terrain', 'layer', 'district', 'layers'),
      edge('treatment-plant', 'layer', 'district', 'layers')],
  };
  const dem = flat ? flatTerrain : offline ? fallbackTerrain : await createDemLoader(fetchTile)({ bbox, origin, zoom: 14, spacingM: 8 })
    .catch(error => {
      if (fetchTile) throw error;
      console.warn(`${bayviewRisingTideName}: terrain unavailable; using schematic terrain (${error.message})`);
      return fallbackTerrain;
    });
  const { scenes } = await executeDistrict(runtime, materials, { offline: !bakeLive, fetchPage });
  const terrain = placeTerrainLayers({ ...dem, grid: {
    ...dem.grid, heights: dem.grid.heights.map(height => height + dem.datumM),
  }, datumM: 0 }, scenes.get('district'));
  const meshes = uniqueMeshNames(terrain.layers.flatMap(layer => layer.meshes));
  if (style !== 'ps2') {
    const sky = sunsetSky(() => [-55, 0, 27], 133, {
      depth: 1150, width: 3400,
      colors: ['#ffd9aa', '#ffca99', '#eda989', '#c88e8a', '#9b7e94', '#6b6c90'],
    });
    sky.geometry.positions = sky.geometry.positions.map((value, i) => i % 3 === 1 ? value * 4.2 - 170 : value);
    meshes.push(sky);
  }
  const text = [source.trimEnd(),
    ...(style === 'ps2' ? [...ps2WorldCommands(origin), 'world sky lighting off'] : []),
    serializeObjects(meshes, materials, { assetRoot: '.' }),
    '',
  ].join('\n');
  if (offline || bakeLive) return text;
  const { commands } = districtTileCommands(graph, 'district', origin, {
    grid: meshes.find(({ name }) => name === groundMeshName).geometry.grid,
  });
  return withLiveTiles(text, commands);
}
