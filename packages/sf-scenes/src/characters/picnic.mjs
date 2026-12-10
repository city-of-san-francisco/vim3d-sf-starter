import { paletteMeshes } from '../ps2-style.mjs';
import { facetedDome, facetedPrism, transformMesh } from './mesh.mjs';

const origin = (x, y, z) => [x, y, z];

export function picnicBlanket({ id = 'blanket', point = origin, yawDeg = 0, x = 0, z = 0, height = () => 0 } = {}) {
  const { add, finish } = paletteMeshes(id, point, yawDeg);
  const colors = ['#c54b45', '#e99a83', '#f3d6af'];
  const step = 0.205;
  for (let j = 0; j < 11; j++) for (let i = 0; i < 17; i++) {
    const left = x + (i - 8.5) * step;
    const back = z + (j - 5.5) * step;
    const shade = i % 2 + j % 2;
    add(`check-${shade}`, colors[shade], { primitive: 'mesh',
      positions: [[left, back], [left, back + step], [left + step, back + step], [left + step, back]]
        .flatMap(([u, v]) => [u, height(u, v) + 0.028, v]),
      indices: [0, 1, 2, 0, 2, 3] });
  }
  return finish();
}

export function picnicCups({ id = 'cups', point = origin, yawDeg = 0, positions = [], height = () => 0 } = {}) {
  const { add, finish } = paletteMeshes(id, point, yawDeg);
  for (const [x, z] of positions) {
    const y = height(x, z) + 0.033;
    for (const [name, color, bottom, top, offset, h] of [
      ['paper', '#f2dbc0', 0.048, 0.061, 0, 0.17],
      ['sleeve', '#ad734d', 0.054, 0.061, 0.037, 0.073],
      ['lid', '#382b34', 0.066, 0.062, 0.164, 0.022],
    ]) add(name, color, transformMesh(facetedPrism(bottom, bottom, top, top, h, { sides: 8 }),
      { translate: [x, y + offset, z] }));
  }
  return finish();
}

export function buildCorgi({ id = 'corgi', position = [0, 0, 0], yawDeg = 0 } = {}) {
  const { add, finish } = paletteMeshes(id, () => position, yawDeg);
  const fur = '#c17d42', cream = '#f2dbb5', dark = '#332c30', ear = '#c98a76';
  const blob = (name, color, translate, size, rotate = [0, 0, 0]) => add(name, color,
    transformMesh(facetedDome(...size, { sides: 8, bands: 4, endPitch: Math.PI }), { translate, rotate }));
  blob('fur', fur, [0, 0.28, -0.055], [0.145, 0.15, 0.315]);
  blob('fur', fur, [0, 0.425, 0.225], [0.136, 0.139, 0.151]);
  blob('white', cream, [0, 0.265, 0.132], [0.132, 0.136, 0.189]);
  blob('white', cream, [0, 0.389, 0.319], [0.095, 0.068, 0.115]);
  blob('white', cream, [0, 0.492, 0.323], [0.028, 0.062, 0.042]);
  blob('fur', fur, [0, 0.37, -0.36], [0.064, 0.129, 0.046], [-43, 0, 0]);
  blob('face', dark, [0, 0.413, 0.409], [0.04, 0.025, 0.027]);
  for (const sign of [-1, 1]) {
    const x = sign * 0.105;
    blob('fur', fur, [x, 0.555, 0.215], [0.059, 0.146, 0.044], [0, 0, -sign * 19]);
    blob('ear', ear, [x + sign * 0.015, 0.575, 0.245], [0.032, 0.086, 0.023], [0, 0, -sign * 18]);
    blob('face', dark, [sign * 0.080, 0.459, 0.329], [0.021, 0.022, 0.016]);
    for (const z of [-0.231, 0.145]) {
      blob('fur', fur, [x, 0.151, z], [0.051, 0.122, 0.067]);
      blob('white', cream, [x, 0.054, z + 0.023], [0.049, 0.054, 0.072]);
    }
  }
  return finish();
}
