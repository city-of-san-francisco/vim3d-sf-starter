import { geometryObject } from './building-base.mjs';
import { nativeHeightGrid } from './heightfield.mjs';

export function terrainApron(field, { transitionM, extentM, color, roughness }) {
  if (!Number.isFinite(transitionM) || !Number.isFinite(extentM) || transitionM <= 0 || extentM <= transitionM) {
    throw new Error('Terrain apron requires 0 < transitionM < extentM');
  }
  const { columns, rows, origin, spacing, heights } = nativeHeightGrid(field);
  const lastX = columns - 1, lastZ = rows - 1;
  const perimeter = [
    ...Array.from({ length: columns }, (_, x) => [x, 0]),
    ...Array.from({ length: lastZ }, (_, z) => [lastX, z + 1]),
    ...Array.from({ length: lastX }, (_, x) => [lastX - x - 1, lastZ]),
    ...Array.from({ length: lastZ - 1 }, (_, z) => [0, lastZ - z - 1]),
  ];
  const edgeHeights = perimeter.map(([x, z]) => heights[z * columns + x]);
  const level = edgeHeights.reduce((min, y) => Math.min(min, y), Infinity);
  const positions = [0, transitionM, extentM].flatMap(distance => perimeter.flatMap(([x, z], i) => [
    origin[0] + x * spacing[0] + distance * (2 * x / lastX - 1),
    distance ? level : edgeHeights[i],
    origin[1] + z * spacing[1] + distance * (2 * z / lastZ - 1),
  ]));
  const indices = [];
  const count = perimeter.length;
  for (const start of [0, count]) {
    for (let i = 0; i < count; i++) {
      const a = start + i, b = start + (i + 1) % count;
      indices.push(a, b, a + count, b, b + count, a + count);
    }
  }
  return { ...geometryObject('terrain-apron', { primitive: 'mesh', positions, indices }, color), roughness };
}
