import { circle, ellipsoid, prism, translateRing } from './landmark-shapes.mjs';
import { surfaceMesh } from './meshes.mjs';
import { groundTopM } from './surface.mjs';
import { box, stationLine } from './transport-geometry.mjs';

export const gardenBounds = [-122.39424, 37.76444, -122.39354, 37.76543];

export function railroadGarden(ground) {
  // Approximate the bend with a quadratic in local scene metres.
  const points = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return [4 + 52 * t - 16 * t * t, -61 - 18 * t + 59 * t * t];
  });
  const path = stationLine(points);
  const offset = (s, d) => {
    const { center, normal } = path.pose(s);
    return center.map((value, i) => value + d * normal[i]);
  };
  const height = ([x, z]) => ground ? (ground.sampleHeight(x, z) ?? 0) : groundTopM;
  function strip(name, from, to, left, right, elevation, color) {
    const stops = Array.from({ length: 21 }, (_, i) => from + (to - from) * i / 20);
    const ring = [...stops.map(s => offset(s, left)), ...stops.reverse().map(s => offset(s, right))];
    const flat = surfaceMesh([ring], ground ? elevation : groundTopM + elevation);
    const geometry = ground ? ground.drapeSurface(flat, elevation) : flat;
    return geometry ? [{ name, color, geometry }] : [];
  }
  const meshes = [
    ...strip('railroad-garden-path', 0, path.length, -1.1, 1.1, 0.15, '#b7a38a'),
  ];
  for (const [i, [start, end]] of [[0, 0.44], [0.49, 1]].entries()) {
    meshes.push(...strip(`railroad-garden-bed-${i + 1}`, path.length * start, path.length * end,
      1.45, 5.45, 0.27, '#5e4d39'));
    for (let j = 0; j < 33; j++) {
      const s = path.length * (start + (end - start) * (j + 0.5) / 33);
      const center = offset(s, 2.1 + (j * 7 % 9) * 0.34);
      meshes.push({ name: `railroad-garden-plant-${i + 1}-${j + 1}`,
        color: ['#526c39', '#6e804a', '#8a8d53'][j % 3],
        geometry: ellipsoid([center[0], height(center) + 0.37, center[1]], [0.33, 0.26, 0.32], 6) });
    }
  }
  const count = Math.ceil(path.length / 2.4);
  for (let i = 0; i <= count; i++) {
    const a = offset(path.length * i / count, 5.5);
    meshes.push(box(`railroad-garden-fence-post-${i + 1}`, a, height(a), [0.09, 1.15, 0.09], '#3b3d38'));
    if (i === count) break;
    const b = offset(path.length * (i + 1) / count, 5.5);
    const center = a.map((value, axis) => (value + b[axis]) / 2);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    for (const [rail, y] of [0.26, 0.93].entries()) {
      meshes.push(box(`railroad-garden-fence-rail-${i + 1}-${rail + 1}`, center,
        height(center) + y, [0.05, 0.05, length], '#464741', yaw));
    }
  }
  const s = path.length * 0.36;
  const center = offset(s, -1.48);
  const yaw = path.pose(s).yaw;
  meshes.push(box('railroad-garden-bench-seat', center, height(center) + 0.47, [0.45, 0.09, 1.85], '#765441', yaw));
  const back = offset(s, -1.7);
  meshes.push(box('railroad-garden-bench-back', back, height(center) + 0.72, [0.08, 0.22, 1.85], '#765441', yaw));
  for (const [i, distance] of [-0.65, 0.65].entries()) {
    const [x, z] = offset(s + distance, -1.5);
    meshes.push({ name: `railroad-garden-bench-leg-${i + 1}`, color: '#343732',
      geometry: prism(translateRing(circle(0.08, 8), x, z), height([x, z]), 0.49) });
  }
  return meshes;
}
