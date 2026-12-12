import {
  defaultSalesforceCrownSampler, fiveFiftyFiveCaliforniaModel, oneEightyOneFremontModel, oneRinconHillModel,
  salesforceTowerModel, threeFortyFiveCaliforniaModel, transamericaPyramidModel,
} from '../../src/skyline-landmarks.mjs';
import { buildPolygonTwilightWindows } from '../../src/twilight-windows.mjs';
import { serializeObjects } from '../../src/vim3d.mjs';

function footprint(x, z, width, depth, angle = 0) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => [
    x + (u * width * cos - v * depth * sin) / 2,
    z + (u * width * sin + v * depth * cos) / 2,
  ]);
}

function crownBands(u, v) {
  const row = v + 0.066 * Math.sin(u * 4 * Math.PI);
  return { ...defaultSalesforceCrownSampler(u, v), paletteIndex: row < 1 / 3 ? 0 : row < 2 / 3 ? 2 : 5 };
}

export function skylineLandmarks() {
  const landmarks = [
    ['transamerica', transamericaPyramidModel, -253, -42, 47, 47, 0.12, 3],
    ['california', fiveFiftyFiveCaliforniaModel, -149, -97, 67, 43, 0.14, 3],
    ['california-345', threeFortyFiveCaliforniaModel, -82, -219, 57, 42, 0.14, 2],
    ['salesforce', salesforceTowerModel, 0, 0, 59, 55, -0.68, 3],
    ['fremont', oneEightyOneFremontModel, 115, -47, 42, 44, -0.68, 3],
    ['rincon', oneRinconHillModel, 223, -116, 34, 32, -0.68, 2],
  ].flatMap(([id, model, x, z, w, d, angle, lod]) =>
    model({ rings: [footprint(x, z, w, d, angle)], base: 0, heightScale: 1, lod,
      ...(id === 'salesforce' && { crownSampler: crownBands }),
    }).parts.map(({ suffix, ...part }) => ({ name: `${id}-${suffix}`, ...part })));

  const blocks = [
    [-522, -207, 62, 51, 83], [-440, -168, 55, 59, 79], [-389, -248, 58, 57, 106],
    [-335, -118, 46, 52, 97], [-298, -200, 46, 37, 140], [-260, -235, 50, 53, 123],
    [-209, -152, 42, 49, 101], [-165, -253, 52, 53, 158], [-113, 7, 55, 40, 79],
    [-61, 58, 38, 42, 57], [-45, -143, 47, 48, 131], [37, -175, 54, 54, 159],
    [61, 52, 36, 38, 66], [85, -261, 56, 46, 112], [160, 10, 44, 47, 87],
    [168, -172, 54, 60, 143], [239, -223, 52, 46, 101], [274, -56, 46, 48, 83],
    [308, -140, 39, 46, 59], [354, -210, 56, 48, 101], [386, -111, 55, 47, 75],
    [464, -159, 65, 49, 103], [533, -229, 61, 54, 71],
  ].flatMap(([x, z, w, d, height], i) => {
    const name = `waterfront-${i}`;
    const ring = footprint(x, z, w, d, -0.27);
    return [
      { name, color: ['#273946', '#414256', '#3a3847'][i % 3], roughness: 0.65,
        geometry: { primitive: 'extrude', footprint: ring, base: 0, height } },
      ...buildPolygonTwilightWindows({ id: name, ring, base: 0, height, warmStrength: 1.25, coolStrength: 0.95 })
        .map(({ suffix, ...part }) => ({ name: `${name}-${suffix}`, ...part })),
    ];
  });
  return serializeObjects([...landmarks, ...blocks], {}, {});
}
