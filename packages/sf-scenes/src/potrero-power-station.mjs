import { circle, translateRing } from './landmark-shapes.mjs';
import { footprintWalls, surfaceMesh } from './meshes.mjs';

export const potreroPowerStationAnchor = [-122.381861, 37.7560165];

export function potreroPowerStationModel({ rings, base, height, heightScale, projection }) {
  const [x, z] = projection.scene(projection.eastNorth(potreroPowerStationAnchor));
  const profile = [[0, 5.25], [5, 5.25], [7, 4.8], [90, 3.15], [90, 3.45], [91.44, 3.45],
    [91.44, 2.6], [88.44, 2.6]];
  const segments = 40;
  const ring = radius => translateRing(circle(radius, segments), x, z);
  const positions = profile.flatMap(([heightM, radius]) =>
    ring(radius).flatMap(([x, z]) => [x, base + heightM * heightScale, z]));
  const indices = [];
  for (let row = 1; row < profile.length; row++) {
    for (let i = 0; i < segments; i++) {
      const a = (row - 1) * segments + i, b = (row - 1) * segments + (i + 1) % segments;
      indices.push(a, a + segments, b + segments, a, b + segments, b);
    }
  }
  return {
    parts: [
      { suffix: 'power-block-walls', color: '#9b7763', material: 'brick-facade', geometry: footprintWalls(rings, base, height) },
      { suffix: 'power-block-roof', color: '#686864', geometry: surfaceMesh(rings, base + height) },
      { suffix: 'stack', color: '#b9a995', geometry: { primitive: 'mesh', positions, indices, smooth: true } },
      { suffix: 'stack-flue', color: '#373633', geometry: surfaceMesh([ring(2.6)], base + 88.44 * heightScale) },
    ],
  };
}
