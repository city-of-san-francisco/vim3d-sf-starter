import { readFile } from 'node:fs/promises';
import { file } from './files.mjs';
import { ps2WorldCommands } from './ps2-style.mjs';
import { withLiveTiles } from './scene-tiles.mjs';
import { districtTileCommands } from './tile-scenes.mjs';

export const bayviewRisingTideName = 'bayview-rising-tide';

const origin = [-122.3896, 37.74605];
const bbox = [-122.39343, 37.7448, -122.39203, 37.74730];
const upland = {
  grid: { columns: 2, rows: 2, origin: [-340, -145], spacing: [130, 290], heights: [7, 7, 7, 7] },
};
const graph = {
  name: bayviewRisingTideName,
  context: 'sf-map',
  nodes: [
    { name: 'upland-footprints', type: 'source:datasf-live', props: [
      { name: 'dataset', value: 'building-footprints' },
      { name: 'bbox', value: bbox },
    ] },
    { name: 'upland-buildings', type: 'gen:buildings', props: [
      { name: 'origin', value: origin },
      { name: 'bbox', value: bbox },
      { name: 'heightScale', value: 1 },
      { name: 'options', value: { color: '#879a9c', fallbackHeightM: 10 } },
    ] },
    { name: 'district', type: 'scene:compose' },
  ],
  edges: [
    { src: { node: 'upland-footprints', port: 'dataset' }, dst: { node: 'upland-buildings', port: 'dataset' } },
    { src: { node: 'upland-buildings', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
  ],
};

export async function buildBayviewRisingTide({ offline, style } = {}) {
  const source = await readFile(file(`scenes/${bayviewRisingTideName}.vim3d`), 'utf8');
  const text = style === 'ps2'
    ? [source.trimEnd(), ...ps2WorldCommands(origin), 'world sky lighting off', ''].join('\n')
    : source;
  if (offline) return text;
  const { commands } = districtTileCommands(graph, 'district', origin, upland);
  return withLiveTiles(text, commands);
}
