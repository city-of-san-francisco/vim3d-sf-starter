import { ellipsoid, mergedGeometry } from './landmark-shapes.mjs';
import { block, layoutFrame, plazaMesh, rod } from './plaza.mjs';
import { surfaceMesh } from './meshes.mjs';

export function civicMonuments(origin, { frame, monuments = [], fountains = [], baseM = 1.4 }) {
  const place = layoutFrame(origin, frame);
  const yaw = ((frame?.bearingDeg ?? 90) - 90) * Math.PI / 180;
  const at = ([u, v], y, du = 0, dv = 0) => {
    const [x, z] = place([u + du, v + dv]);
    return [x, baseM + y, z];
  };
  const post = (center, h, r, y = 0) => rod(at(center, y), at(center, y + h), r, 12);
  const figure = (center, start, h, stance = 0) => {
    const limb = (from, to, radius) => rod(at(center, start + from[0] * h, from[1] * h, from[2] * h),
      at(center, start + to[0] * h, to[1] * h, to[2] * h), radius * h, 7);
    return [
      ellipsoid(at(center, start + h * 0.60), [h * 0.15, h * 0.28, h * 0.105], 9),
      ellipsoid(at(center, start + h * 0.92), [h * 0.075, h * 0.091, h * 0.073], 9),
      limb([0.46, -0.055, 0], [0.02, -0.09, -0.055], 0.055),
      limb([0.46, 0.055, 0], [0.02, 0.09, 0.06], 0.055),
      limb([0.76, 0.1, 0], [0.43 + stance, 0.24, -0.04], 0.045),
      limb([0.76, -0.1, 0], [0.48, -0.18, 0.11], 0.045),
    ];
  };
  return [
    ...monuments.flatMap(({ id, center, heightM, pedestalM, shape, color = '#aaa39b' }) => {
      const stone = [], bronze = [];
      if (shape === 'column') {
        stone.push(post(center, 0.32, 4.4), post(center, 0.48, 3.45, 0.32),
          post(center, 0.62, 1.9, 0.8), post(center, pedestalM - 1.66, 0.86, 1.42),
          post(center, 0.24, 1.1, pedestalM - 0.24));
        bronze.push(...figure(center, pedestalM, heightM, 0.22));
        for (const [u, v] of [[2.4, 0], [0, 2.4], [-2.4, 0]]) {
          bronze.push(...figure([center[0] + u, center[1] + v], 0.8, 1.8));
        }
      } else {
        stone.push(block(at(center, 0.19), [3.7, 0.38, 3.1], yaw),
          block(at(center, pedestalM / 2), [2.25, pedestalM, 1.75], yaw),
          block(at(center, pedestalM), [2.55, 0.26, 1.95], yaw));
        const y = pedestalM + 0.14, h = heightM;
        bronze.push(
          ellipsoid(at(center, y + 0.49 * h), [0.53 * h, 0.23 * h, 0.18 * h], 12),
          rod(at(center, y + 0.53 * h, 0.32 * h), at(center, y + 0.83 * h, 0.52 * h), 0.11 * h),
          ellipsoid(at(center, y + 0.84 * h, 0.61 * h), [0.19 * h, 0.12 * h, 0.10 * h], 9),
          rod(at(center, y + 0.52 * h, -0.44 * h), at(center, y + 0.18 * h, -0.58 * h), 0.035 * h),
          ...figure(center, y + 0.55 * h, 0.66 * h, 0.12),
        );
        for (const [u, v, du] of [[0.34, 0.12, 0.21], [0.32, -0.12, 0.41], [-0.36, 0.12, -0.48], [-0.35, -0.12, -0.3]]) {
          bronze.push(rod(at(center, y + 0.45 * h, u * h, v * h),
            at(center, y, du * h, v * h), 0.052 * h, 8));
        }
      }
      return [
        plazaMesh(`${id}-granite`, mergedGeometry(stone), color, { terrainSolidAnchor: place(center) }),
        plazaMesh(`${id}-bronze`, mergedGeometry(bronze), '#343e35', { roughness: 0.68, terrainSolidAnchor: place(center) }),
      ];
    }),
    ...fountains.flatMap(({ id, outline, ledges = [], slabs = [], color = '#8b8170' }) => {
      const outside = outline.map(place);
      const center = outline.reduce(([u, v], [x, y]) => [u + x / outline.length, v + y / outline.length], [0, 0]);
      const insetRing = scale => outline.map(([u, v]) =>
        place([center[0] + (u - center[0]) * scale, center[1] + (v - center[1]) * scale]));
      const rim = ledges.map(({ inset, top, width }) => {
        const outer = insetRing(inset), inner = insetRing(inset - width);
        const risers = [outer, inner].map((ring, side) => ({
          positions: ring.flatMap(([x, z]) => [x, baseM, z, x, baseM + top, z]),
          indices: ring.flatMap((_, i) => {
            const a = i * 2, b = ((i + 1) % ring.length) * 2;
            return side ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1];
          }),
        }));
        return { geometry: mergedGeometry([surfaceMesh([outer, inner], baseM + top), ...risers]),
          terrainLedge: { outer, inner, baseM, topM: baseM + top } };
      });
      return [
        plazaMesh(`${id}-basin`, surfaceMesh([outside], baseM + 0.025), '#6c6555', { roughness: 0.95, terrainTopM: baseM + 0.025 }),
        ...rim.map(({ geometry, terrainLedge }, i) => plazaMesh(`${id}-ledge-${i + 1}`, geometry, color, { terrainLedge })),
        ...['light', 'dark'].flatMap((tone, i) => slabs.length <= i ? [] : [plazaMesh(`${id}-slabs-${tone}`, mergedGeometry(
          slabs.filter((_, j) => j % 2 === i).map(([u, v, w, d, h, angle = 0]) =>
            block(at([u, v], h / 2), [w, h, d], yaw + angle * Math.PI / 180))),
          i ? '#8d795f' : '#b0a18e', { terrainVertexGrade: true })]),
      ];
    }),
  ];
}
