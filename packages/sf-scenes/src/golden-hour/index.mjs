// What a district recipe asks for to get the golden-hour sky and Karl the Fog. The sky is a
// picture written beside the scene and read with `world environment hdr`; Karl is a mesh.
import { solarPosition } from '@vim3d/core';
import { skyImage, sunlight } from './atmosphere.mjs';
import { encodeHdr } from './hdr.mjs';
import { frontAt, karlMeshes, solarHour } from './karl.mjs';
import { noiseTexture } from './noise.mjs';

export { frontAt, karlMeshes, reachMap, solarHour } from './karl.mjs';

let noise;
const skies = new Map();

/** The folder beside a generated scene that holds its sky. */
export const skyFolder = 'skies';

function sunFor(world) {
  if (!world.datetime) throw new Error('An atmosphere environment needs a world datetime');
  return solarPosition(Date.parse(world.datetime), world.latitude, world.longitude);
}

/** The sky for a scene's moment, computed once per process: `{ sun, image }`. */
export function atmosphereSky(world, { cloud = 0.46, murk = 0, cameraHeightM = 2, width = 1536 } = {}) {
  const sun = sunFor(world), key = JSON.stringify([sun.direction, cloud, murk, cameraHeightM, width]);
  if (!skies.has(key)) {
    noise ??= noiseTexture();
    skies.set(key, { sun, image: skyImage({ sun: sun.direction, width, height: width / 2, cloud, murk, cameraHeightM, noise }) });
  }
  return skies.get(key);
}

/**
 * Turns `environment: { mode: 'atmosphere', … }` into the lighting a scene writes: an HDR environment at
 * `skies/<scene>.hdr`, and unless the recipe sets its own, haze the colour of the horizon at that moment.
 */
export function atmosphereLighting(name, world, lighting) {
  const { mode, intensity = 0.45, rotation, cloud, murk, cameraHeightM, width, ...rest } = lighting.environment;
  const { image } = atmosphereSky(world, { cloud, murk, cameraHeightM, width });
  const haze = lighting.haze && { color: image.horizon.map(v => +Math.min(1, v).toFixed(3)), ...lighting.haze };
  return { ...lighting, haze, environment: { ...rest, mode: 'hdr', asset: `${skyFolder}/${name}.hdr`, intensity, rotation } };
}

/** The HDR picture for a scene whose lighting asks for the atmosphere. */
export function atmosphereHdr(world, environment) {
  const { cloud, murk, cameraHeightM, width } = environment;
  const { image } = atmosphereSky(world, { cloud, murk, cameraHeightM, width });
  return encodeHdr(image.width, image.height, image.data);
}

/**
 * Karl's meshes for a district: over the terrain grid when there is one, or over flat ground the size of the
 * district when it is built offline. The front comes from the recipe, or from the solar hour of the scene.
 */
export function karlLayer({ world, karl, grid, bounds }) {
  const { front, late, ...options } = karl;
  const reach = front ?? frontAt(solarHour(Date.parse(world.datetime), world.longitude), { late });
  if (!grid) {
    // Scene metres, as a terrain descriptor has them: x east from the west edge, rows south (+z) from the north edge.
    const [west, south, east, north] = bounds, spacing = 120;
    const columns = Math.max(2, Math.round((east - west) / spacing) + 1), rows = Math.max(2, Math.round((north - south) / spacing) + 1);
    grid = { columns, rows, origin: [west, -north], spacing: [(east - west) / (columns - 1), (north - south) / (rows - 1)],
      heights: new Float64Array(columns * rows) };
  }
  noise ??= noiseTexture();
  return karlMeshes({ ...options, grid, front: reach, noise, glow: lidGlow(world) });
}

/**
 * The lid of the layer takes the sun's colour: in the game, sunlight soaks a little way into the top of the volume and
 * comes back out. A surface cannot do that, so the same light is added as a glow in the sun's colour at that moment,
 * strongest round sunset, when a flat top gets almost no direct light, and gone at night.
 */
export function lidGlow(world) {
  const { elevation } = sunFor(world), sin = Math.sin((elevation * Math.PI) / 180), sun = sunlight(sin);
  const peak = Math.max(...sun);
  if (!(peak > 1e-3)) return undefined;
  const low = Math.min(1, Math.max(0, (elevation + 2) / 6)) * (1 - Math.min(1, Math.max(0, (elevation - 15) / 25)));
  const tint = sun.map(v => 0.45 + 0.55 * (v / peak));
  const hex = '#' + tint.map(v => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('');
  return { color: hex, strength: +(0.26 * low).toFixed(3) };
}
