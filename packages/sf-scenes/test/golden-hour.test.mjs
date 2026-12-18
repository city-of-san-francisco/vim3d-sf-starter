import assert from 'node:assert/strict';
import test from 'node:test';
import { solarPosition } from '@constructive-3d/core';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { skyImage } from '../src/golden-hour/atmosphere.mjs';
import { encodeHdr } from '../src/golden-hour/hdr.mjs';
import { frontAt, karlMeshes, reachMap, solarHour } from '../src/golden-hour/karl.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { worldCommands } from '../src/world.mjs';

const gate = { lat: 37.8197, lon: -122.4786 };
const sunAt = iso => solarPosition(Date.parse(iso), gate.lat, gate.lon);
const pixel = ({ width, data }, x, y) => [0, 1, 2].map(c => data[(y * width + x) * 3 + c]);

test('the sky is blue overhead at noon and red at the horizon at sunset', () => {
  const noon = skyImage({ sun: sunAt('2026-07-25T13:00:00-07:00').direction, width: 128, height: 64 });
  const dusk = skyImage({ sun: sunAt('2026-07-25T20:15:00-07:00').direction, width: 128, height: 64 });
  assert.ok(noon.zenith[2] > noon.zenith[0] * 1.5, 'noon zenith is blue');
  assert.ok(dusk.horizon[0] > dusk.horizon[2] * 1.5, 'sunset horizon is red');
  assert.ok(dusk.sunlight[0] > dusk.sunlight[2] * 5, 'the setting sun is red');
});

test('the sun in the picture is where Constructive3D puts the sun light', () => {
  const sun = sunAt('2026-07-25T19:30:00-07:00'), sky = skyImage({ sun: sun.direction, width: 256, height: 128, cloud: 0 });
  let best = [0, 0, -1];
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    const value = pixel(sky, x, y).reduce((a, b) => a + b);
    if (value > best[2]) best = [x, y, value];
  }
  // Three.js reads an equirectangular environment with u = atan2(z, x) and row 0 straight up.
  const [dx, dy, dz] = sun.direction;
  const u = Math.atan2(dz, dx) / (2 * Math.PI) + 0.5, v = 0.5 - Math.asin(dy) / Math.PI;
  assert.ok(Math.abs(best[0] - u * 256) <= 2, `sun column ${best[0]}, expected ${u * 256}`);
  assert.ok(Math.abs(best[1] - v * 128) <= 2, `sun row ${best[1]}, expected ${v * 128}`);
});

test('city glow adds pink near the horizon and leaves daylight unchanged', () => {
  const options = { sun: sunAt('2026-12-12T17:38:00-08:00').direction, width: 128, height: 64 };
  const base = skyImage(options);
  const city = skyImage({ ...options, cityGlow: true });
  const delta = (y, c) => pixel(city, 64, y)[c] - pixel(base, 64, y)[c];
  assert.ok(delta(31, 0) > delta(31, 1) * 2);
  assert.ok(delta(31, 0) > delta(14, 0) * 2);
  const daylight = { ...options, sun: sunAt('2026-07-25T13:00:00-07:00').direction };
  assert.deepEqual(skyImage({ ...daylight, cityGlow: true }).data, skyImage(daylight).data);
});

test('the .hdr writer round-trips through the loader Constructive3D uses', () => {
  const width = 64, height = 8, data = new Float32Array(width * height * 3);
  for (let i = 0; i < data.length; i += 3) Object.assign(data, { [i]: (i % 17) * 0.4, [i + 1]: 1.5, [i + 2]: i / data.length });
  const bytes = encodeHdr(width, height, data);
  const image = new RGBELoader().setDataType(1015).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.equal(image.width, width);
  assert.equal(image.height, height);
  for (let i = 0; i < width * height; i++) {
    // RGBE shares one exponent per pixel, so each channel is good to one step of the brightest one.
    const step = Math.max(...data.subarray(i * 3, i * 3 + 3)) / 128;
    for (let c = 0; c < 3; c++) {
      const want = data[i * 3 + c], got = image.data[i * 4 + c];
      assert.ok(Math.abs(got - want) <= step, `pixel ${i} channel ${c}: ${got} for ${want}`);
    }
  }
});

test('Karl reaches the gap in a ridge before the land behind it, and clears in the afternoon', () => {
  // A ridge 200 m high along x = 20 cells with a gap at sea level, on a grid of 60 m cells.
  const columns = 60, rows = 40, heights = new Float64Array(columns * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    heights[j * columns + i] = i >= 20 && i < 24 && (j < 18 || j > 22) ? 200 : i >= 24 ? 20 : -10;
  }
  const grid = { columns, rows, origin: [0, 0], spacing: [60, 60], heights };
  const reach = reachMap(grid), at = (i, j) => reach[j * columns + i];
  assert.ok(at(5, 20) < at(22, 20), 'open sea is easier to reach than the gap');
  assert.ok(at(22, 20) < at(30, 5), 'the gap is easier to reach than the land behind the ridge');
  assert.ok(frontAt(14) < 0 && frontAt(19) > 0.4, 'clear at two, in through the Gate by sunset');
  assert.ok(frontAt(19, { late: true }) < frontAt(19), 'a late evening keeps the fog out');
  const [fog] = karlMeshes({ grid, front: 0.3, cellM: 60 });
  const ys = fog.geometry.positions.filter((_, k) => k % 3 === 1);
  assert.ok(Math.max(...ys) > 100 && Math.max(...ys) < 260, 'the top of the layer is a couple of hundred metres up');
  assert.deepEqual(karlMeshes({ grid, front: -0.2, cellM: 60 }), [], 'no mesh when the fog covers nothing');
});

test('solar hours follow the sun over San Francisco', () => {
  const noonPdt = solarHour(Date.parse('2026-07-25T13:00:00-07:00'), gate.lon);
  assert.ok(Math.abs(noonPdt - 11.75) < 0.2, `1 pm daylight time is about a quarter to twelve by the sun, got ${noonPdt}`);
});

test('an hdr environment is written as Constructive3D world commands', () => {
  const world = { latitude: 37.8, longitude: -122.4, timezone: 'America/Los_Angeles', sky: true, sun: true };
  const commands = worldCommands(world, { environment: { mode: 'hdr', asset: 'skies/x.hdr', intensity: 0.8, rotation: 15 },
    haze: { density: 0.0001, color: [0.6, 0.5, 0.3], height: 600, anisotropy: 0.6 } });
  assert.ok(commands.includes('world environment hdr skies/x.hdr'));
  assert.ok(commands.includes('world environment rotation 15'));
  assert.ok(commands.includes('world haze height 600'));
  assert.throws(() => worldCommands(world, { environment: { mode: 'hdr', asset: 'https://example.com/sky.hdr' } }));
});

test('golden-hour scenes build offline with Karl, an HDR sky and their own cameras', async () => {
  const entries = await sceneEntries();
  const cameras = { 'golden-hour': 'Golden-Hour', 'golden-hour-gate': 'Gate-Over-Karl', 'golden-hour-headlands': 'Battery-Spencer',
    'golden-hour-bay': 'Bay-Toward-Alcatraz', 'golden-hour-ocean-beach': 'Ocean-Beach' };
  for (const [name, camera] of Object.entries(cameras)) {
    const text = await buildScene(name, entries.get(name), { offline: true });
    const frame = checkScene(name, text);
    assert.match(text, new RegExp(`^world environment hdr skies/${name}\\.hdr$`, 'm'));
    assert.match(text, new RegExp(`^view camera ${camera}$`, 'm'));
    assert.equal(frame.world.environment.kind, 'hdr');
    assert.ok(frame.world.haze.density > 0);
    assert.ok(frame.objects.some(({ path }) => path === '/obj/karl'), `${name} has fog`);
  }
});
