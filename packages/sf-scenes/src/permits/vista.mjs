import { Heightfield } from '@vim3d/core';
import { createDemLoader } from '../dem.mjs';
import { sunsetSky } from '../ps2-style.mjs';
import { cityTerrainExtent } from '../terrain-preview.mjs';

function backdrop(camera) {
  const [x, , z] = camera.position;
  const dx = camera.target[0] - x, dz = camera.target[2] - z;
  const yaw = Math.atan2(-dx, -dz) * 180 / Math.PI;
  const sky = sunsetSky((u, y, v) => [x + u, y, z + v], yaw, {
    depth: 13500, width: 56000, bottom: -4700, band: 1700,
    colors: ['#eb886e', '#f6a77e', '#be6984', '#865476', '#504064', '#292945'],
  });
  return { ...sky, color: '#11111a', emission: { color: '#ffffff', strength: 0.35 } };
}

export function horizonMesh(coarse, local) {
  const field = new Heightfield(coarse.grid);
  const [west, south, east, north] = local.ground.bounds;
  const axis = (samples, low, high) => [...new Set([...samples, low, high])].sort((a, b) => a - b);
  const xs = axis(field.x, west, east), zs = axis(field.z, south, north);
  const positions = [], indices = [], colors = [];
  const water = [0.16, 0.29, 0.40], land = [0.25, 0.28, 0.36], hill = [0.34, 0.34, 0.45];
  for (const z of zs) for (const x of xs) {
    const elevation = (field.sampleHeight(x, z) ?? 0) + coarse.datumM;
    const inside = x >= west && x <= east && z >= south && z <= north;
    const y = (inside ? local.ground.sampleHeight(x, z) : null) ?? Math.max(0, elevation) - local.datumM;
    positions.push(x, y, z);
    const blend = Math.min(1, Math.max(0, elevation / 140));
    colors.push(...(elevation <= 0.15 ? water : land.map((value, i) => value + blend * (hill[i] - value))));
  }
  for (let row = 0; row < zs.length - 1; row++) for (let col = 0; col < xs.length - 1; col++) {
    if (xs[col] >= west && xs[col + 1] <= east && zs[row] >= south && zs[row + 1] <= north) continue;
    const a = row * xs.length + col, b = a + xs.length;
    indices.push(a, b, b + 1, a, b + 1, a + 1);
  }
  return { name: 'sf-horizon', color: '#ffffff', roughness: 1,
    geometry: { primitive: 'mesh', positions, indices, colors, smooth: true } };
}

export async function housingVista({ origin }, camera, terrain, fetchTile) {
  const sky = backdrop(camera);
  if (!terrain) return [sky];
  try {
    const coarse = await createDemLoader(fetchTile)({ ...cityTerrainExtent.terrain, bbox: cityTerrainExtent.bbox, origin });
    return [sky, horizonMesh(coarse, terrain)];
  } catch (error) {
    if (fetchTile) throw error;
    console.warn(`sf-permits-housing: horizon unavailable (${error.message})`);
    return [sky];
  }
}
