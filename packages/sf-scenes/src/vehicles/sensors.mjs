import { facetedBox, facetedPrism, transformMesh } from '../characters/mesh.mjs';

const box = (w, h, d, x, y, z) =>
  transformMesh(facetedBox(w, h, d), { translate: [x, y, z] });
const drum = (bottom, top, h, x, y, z) =>
  transformMesh(facetedPrism(bottom, bottom, top, top, h, { sides: 10 }), { translate: [x, y, z] });

export const SENSOR_RIGS = {
  'lidar-dome'(add, { top, roofZ, bx, belt, zr0, zf0 }) {
    add('sensorShell', drum(0.39, 0.29, 0.12, 0, top, roofZ));
    add('sensorLens', drum(0.29, 0.28, 0.15, 0, top + 0.12, roofZ));
    add('sensorShell', drum(0.28, 0.17, 0.08, 0, top + 0.27, roofZ));
    for (const side of [-1, 1]) {
      add('sensorShell', box(0.22, 0.16, 0.25, side * bx, belt, zf0 - 0.23));
      add('sensorLens', box(0.07, 0.08, 0.16, side * (bx + 0.11), belt, zf0 - 0.23));
      add('sensorLens', box(0.14, 0.12, 0.2, side * bx, belt, zr0 + 0.22));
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
