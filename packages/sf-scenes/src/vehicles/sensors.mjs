import { facetedBox, facetedPrism, transformMesh } from '../characters/mesh.mjs';

const box = (w, h, d, x, y, z) =>
  transformMesh(facetedBox(w, h, d), { translate: [x, y, z] });
const drum = (bottom, top, h, x, y, z) =>
  transformMesh(facetedPrism(bottom, bottom, top, top, h, { sides: 10 }), { translate: [x, y, z] });

export const SENSOR_RIGS = {
  'lidar-dome'(add, { top, roofZ, bx, belt, zf0, hood, zF, deck, zR, tailW }) {
    const z = roofZ + 0.12;
    add('sensorShell', drum(0.42, 0.36, 0.084, 0, top, z));
    add('sensorShell', drum(0.245, 0.212, 0.127, 0, top + 0.084, z));
    add('sensorLens', drum(0.223, 0.205, 0.067, 0, top + 0.134, z));
    add('sensorShell', drum(0.212, 0.149, 0.052, 0, top + 0.201, z));
    add('sensorShell', box(0.12, 0.13, 0.045, 0, hood - 0.31, zF + 0.027));
    add('sensorLens', box(0.068, 0.062, 0.009, 0, hood - 0.295, zF + 0.052));
    for (const side of [-1, 1]) {
      const x = side * (bx + 0.062);
      add('sensorShell', box(0.21, 0.10, 0.19, x, belt + 0.047, zf0 - 0.13));
      add('sensorLens', box(0.081, 0.055, 0.015, x + side * 0.042, belt + 0.043, zf0 - 0.033));
      add('sensorShell', box(0.127, 0.079, 0.13, side * tailW * 0.91, deck - 0.265, zR + 0.013));
      add('sensorLens', box(0.068, 0.047, 0.012, side * tailW * 0.91, deck - 0.265, zR - 0.055));
    }
  },
  'corner-pods'(add, { top, tx, zr1, zf1 }) {
    for (const side of [-1, 1]) for (const z of [zr1 + 0.20, zf1 - 0.20]) {
      const x = side * tx * 0.94;
      add('sensorShell', drum(0.23, 0.19, 0.17, x, top - 0.055, z));
      add('sensorLens', drum(0.175, 0.15, 0.065, x, top + 0.115, z));
    }
  },
  'lidar-bar'(add, { top, roofZ, tx }) {
    add('sensorShell', box(tx * 1.75, 0.08, 0.40, 0, top + 0.04, roofZ));
    for (const x of [-tx * 0.71, 0, tx * 0.71]) {
      add('sensorLens', drum(0.125, 0.125, 0.115, x, top + 0.08, roofZ));
      add('sensorShell', drum(0.125, 0.095, 0.04, x, top + 0.195, roofZ));
    }
  },
};
