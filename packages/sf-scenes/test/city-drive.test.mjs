import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { Heightfield, evaluateFrame, fromStorageGraph } from '@constructive-3d/core';
import { Color, Euler, Raycaster, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from 'three';
import { cityDriveName, cityDriveOrigin } from '../src/city-drive-config.mjs';
import { createCityDriveMaterials } from '../src/city-drive-materials.mjs';
import { driveTilesAt, streamDriveTiles } from '../src/city-drive-tiles.mjs';
import { buildDriveTile, readDriveTile } from '../src/city-drive-world.mjs';
import { easeCityDriveHeight, seatCityDrive } from '../src/driving.mjs';
import { driveSetup } from '../src/game-rig.mjs';
import { localProjection } from '../src/geometry.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';

test('city drive compiles without network access and reuses the game car rig', async () => {
  const scene = await buildScene(cityDriveName, (await sceneEntries()).get(cityDriveName), { offline: true });
  assert.match(scene, /view camera City-Drive/);
  assert.match(scene, /Building Footprints/);
  checkScene(cityDriveName, scene);
  const { route, rig } = driveSetup(cityDriveName);
  assert.equal(route.city, true);
  assert.equal(route.spawn.y, 0);
  const frame = evaluateFrame(fromStorageGraph(rig).value, 0);
  assert.ok(frame.value.cameras.some(({ path, parent }) => path === '/obj/car-chase' && parent === '/obj/car-rig'));
});

test('camera radius selects nearby clipped cells, not corner cells outside the circle', () => {
  const cells = driveTilesAt(250, 250, 80, [-200, -200, 600, 650]);
  assert.deepEqual(cells.map(({ key }) => key), ['0/0', '0/1', '1/0']);
  assert.deepEqual(cells[2].bounds, [320, 0, 600, 320]);
});

test('tile stream retains a buffer, caps concurrent jobs, and removes stale results', async () => {
  const pending = [];
  const removed = [];
  const stream = streamDriveTiles({
    bounds: [-1000, -1000, 1000, 1000], radius: 50, hysteresis: 30, maxConcurrent: 1,
    load: (cell, signal) => new Promise(resolve => pending.push({ cell, signal, resolve })),
    remove: value => removed.push(value),
  });
  stream.update(100, 100);
  await setImmediate();
  pending[0].resolve('west');
  await setImmediate();
  assert.deepEqual([...stream.values()], ['west']);
  stream.update(375, 100);
  await setImmediate();
  assert.equal(stream.get('0/0'), 'west');
  assert.equal(pending[1].cell.key, '1/0');
  stream.update(975, 100);
  await setImmediate();
  assert.equal(pending.length, 2);
  assert.ok(pending[1].signal.aborted);
  assert.deepEqual(removed, ['west']);
  assert.deepEqual([...stream.values()], []);
  pending[1].resolve('late');
  await setImmediate();
  assert.equal(pending[2].cell.key, '3/0');
  assert.deepEqual(removed, ['west', 'late']);
  pending[2].resolve('east');
  await setImmediate();
  assert.equal(stream.get('3/0'), 'east');
  stream.dispose();
  assert.deepEqual(removed, ['west', 'late', 'east']);
});

test('tile reads are local, have feature budgets, and isolate a failed elevation source', async () => {
  const signal = new AbortController().signal;
  const datasets = [];
  const bounds = [0, 0, 320, 320];
  let elevationCall;
  const { terrain, buildings, streets, warnings } = await readDriveTile({ bounds }, signal, false, {
    readElevation: async (config, options) => {
      elevationCall = [config.sceneBounds, options.signal];
      throw new Error('DEM unavailable');
    },
    readFeatures: async (id, [west, south, east, north], options) => {
      assert.ok(east - west < 0.005 && north - south < 0.005);
      assert.equal(options.signal, signal);
      assert.equal(options.maxFeatures, 1500);
      datasets.push(id);
      return [id];
    },
  });
  assert.deepEqual(elevationCall, [bounds, signal]);
  assert.deepEqual(datasets, ['building-footprints', 'street-centerlines']);
  assert.deepEqual({ terrain, buildings, streets, warnings }, {
    terrain: null, buildings: ['building-footprints'], streets: ['street-centerlines'], warnings: ['terrain unavailable'],
  });
});

test('traffic and streetlights exclude paper roads without excluding real roads in the same classes', () => {
  const { wgs84 } = localProjection(cityDriveOrigin);
  const bounds = [0, 0, 320, 320];
  const streets = [
    ['3', 'PAPER_FWYS'], ['4', 'PAPER_FWYS'], ['3', 'STREETS'], ['4', 'STREETS'],
  ].map(([classcode, layer], i) => ({
    type: 'Feature', properties: { cnn: String(i + 1), classcode, layer },
    geometry: { type: 'LineString', coordinates: [[20, 100 + 30 * i], [300, 100 + 30 * i]].map(wgs84) },
  }));
  const materials = createCityDriveMaterials();
  const { tile, minimap, roads } = buildDriveTile({ key: '0/0', bounds },
    { buildings: [], streets, warnings: [] }, materials);
  try {
    assert.equal(minimap.streets.length, 4);
    assert.deepEqual(roads.map(({ id }) => id), ['3', '4']);
  } finally {
    for (const mesh of tile.children) mesh.geometry.dispose();
    materials.dispose();
  }
});

test('the car samples the rendered terrain; roads drape and crossing shells belong to one tile', () => {
  const bounds = [0, 0, 320, 320];
  const { wgs84 } = localProjection(cityDriveOrigin);
  const building = { type: 'Feature', properties: { sf16_bldgid: '15', hgt_median_m: '8' },
    geometry: { type: 'Polygon', coordinates: [[[315, 20], [330, 20], [330, 40], [315, 40], [315, 20]].map(wgs84)] } };
  const street = { type: 'Feature', properties: { cnn: '1', streetname: 'Test' },
    geometry: { type: 'LineString', coordinates: [[0, 160], [340, 160]].map(wgs84) } };
  const materials = createCityDriveMaterials();
  const data = { buildings: [building], streets: [street], warnings: [],
    terrain: { datum: 10, grid: { columns: 2, rows: 2, extent: bounds, heights: [0, 8, 16, 30] } } };
  const { tile, heightAt, minimap } = buildDriveTile({ key: '0/0', bounds }, data, materials);
  const neighbor = buildDriveTile({ key: '1/0', bounds: [320, 0, 640, 320] },
    { ...data, terrain: null, streets: [] }, materials);
  try {
    assert.equal(tile.children.length, 3);
    assert.equal(neighbor.tile.children.length, 1);
    assert.equal(neighbor.heightAt(330, 40), 0);
    const ray = new Raycaster(new Vector3(150, 200, 160), new Vector3(0, -1, 0));
    const hits = ray.intersectObject(tile, true);
    assert.ok(Math.abs(hits.at(-1).point.y - heightAt(150, 160)) < 1e-5);
    assert.ok(hits[0].point.y > heightAt(150, 160));
    assert.deepEqual(minimap.bounds, bounds);
    assert.deepEqual(minimap.streets.map(line => line.map(point => point.map(value => Math.round(value) || 0))),
      [[[0, 160], [320, 160]]]);
    assert.deepEqual(minimap.buildings[0][0].map(point => point.map(Math.round)),
      [[315, 20], [330, 20], [330, 40], [315, 40]]);
    assert.equal(minimap.buildings.length, 1);
    assert.deepEqual(neighbor.minimap.buildings, []);
    assert.deepEqual(neighbor.minimap.streets, []);

    const [ground, shell, road] = tile.children.map(mesh => mesh.geometry);
    const verifyPlanarUV = (geometry, size, start = 0) => {
      const { position, uv } = geometry.attributes;
      assert.equal(uv.count, position.count);
      for (let i = start; i < position.count; i++) {
        assert.ok(Math.abs(uv.getX(i) - position.getX(i) / size) < 1e-5);
        assert.ok(Math.abs(uv.getY(i) + position.getZ(i) / size) < 1e-5);
      }
    };
    verifyPlanarUV(ground, 2);
    verifyPlanarUV(road, 4);
    const { tileSize } = materials.buildingFor('15');
    const { position, uv } = shell.attributes;
    for (let i = 0; i < 24; i += 6) {
      const side = Math.hypot(position.getX(i + 1) - position.getX(i), position.getZ(i + 1) - position.getZ(i));
      assert.ok(Math.abs(uv.getX(i + 1) - uv.getX(i) - side / tileSize) < 1e-5);
      assert.ok(Math.abs(uv.getY(i + 1) - uv.getY(i) - 8 / tileSize) < 1e-5);
    }
    verifyPlanarUV(shell, tileSize, 24);
  } finally {
    for (const mesh of [...tile.children, ...neighbor.tile.children]) mesh.geometry.dispose();
    materials.dispose();
  }
});

test('each part of a multipart footprint is only rendered by its owning tile', () => {
  const { wgs84 } = localProjection(cityDriveOrigin);
  const rectangle = (west, east) => [[[west, 20], [east, 20], [east, 40], [west, 40], [west, 20]].map(wgs84)];
  const building = { type: 'Feature', properties: { sf16_bldgid: '15', hgt_median_m: '8' },
    geometry: { type: 'MultiPolygon', coordinates: [rectangle(315, 330), rectangle(350, 365)] } };
  const materials = createCityDriveMaterials();
  const data = { buildings: [building], streets: [], terrain: null, warnings: [] };
  const west = buildDriveTile({ key: '0/0', bounds: [0, 0, 320, 320] }, data, materials).tile;
  const east = buildDriveTile({ key: '1/0', bounds: [320, 0, 640, 320] }, data, materials).tile;
  const roofAt = (tile, x) => new Raycaster(new Vector3(x, 20, 30), new Vector3(0, -1, 0))
    .intersectObject(tile, true).some(({ point }) => point.y > 0);
  try {
    assert.ok(roofAt(west, 325));
    assert.ok(!roofAt(east, 325));
    assert.ok(roofAt(east, 355));
    assert.ok(!roofAt(west, 355));
  } finally {
    for (const mesh of [...west.children, ...east.children]) mesh.geometry.dispose();
    materials.dispose();
  }
});

test('minimap retains footprint holes and all in-tile parts of a multiline street', () => {
  const { wgs84 } = localProjection(cityDriveOrigin);
  const path = points => points.map(wgs84);
  const outer = path([[10, 10], [100, 10], [100, 100], [10, 100], [10, 10]]);
  const hole = path([[20, 20], [20, 40], [40, 40], [40, 20], [20, 20]]);
  const buildings = [{ properties: { sf16_bldgid: 'courtyard' },
    geometry: { type: 'Polygon', coordinates: [outer, hole] } }];
  const streets = [{ properties: { cnn: '1' }, geometry: { type: 'MultiLineString',
    coordinates: [path([[20, 20], [40, 40], [60, 50]]), path([[400, 400], [450, 450]])] } }];
  const materials = createCityDriveMaterials();
  const { minimap, tile } = buildDriveTile({ key: '0/0', bounds: [0, 0, 320, 320] },
    { buildings, streets, terrain: null, warnings: [] }, materials);
  try {
    assert.deepEqual(minimap.buildings.map(polygon => polygon.map(ring => ring.length)), [[4, 4]]);
    assert.deepEqual(minimap.streets.map(line => line.map(point => point.map(Math.round))),
      [[[20, 20], [40, 40], [60, 50]]]);
  } finally {
    for (const mesh of tile.children) mesh.geometry.dispose();
    materials.dispose();
  }
});

test('water keeps its vertex tint without a grass map', () => {
  const bounds = [0, 0, 320, 320];
  const materials = createCityDriveMaterials();
  const { tile } = buildDriveTile({ key: '0/0', bounds }, { buildings: [], streets: [], warnings: [],
    terrain: { datum: 0, grid: { extent: bounds, columns: 2, rows: 2, heights: [-1, -1, -1, -1] } } }, materials);
  const [ground] = tile.children;
  try {
    assert.equal(ground.material, materials.water);
    assert.equal(ground.material.map, null);
    const color = new Color().fromBufferAttribute(ground.geometry.attributes.color, 0);
    assert.equal(color.getHexString(), '4d8589');
  } finally {
    ground.geometry.dispose();
    materials.dispose();
  }
});

test('drive materials share repeating maps, fall back on a load error, and dispose assets', () => {
  const requests = new Map();
  let changes = 0;
  const materials = createCityDriveMaterials({
    loader: { load(url, success, progress, error) {
      const texture = new Texture();
      requests.set(url, { success, error, texture });
      return texture;
    } },
    onChange: () => changes++,
  });
  assert.equal(requests.size, 7);
  const { ground, road } = materials;
  assert.equal(ground.map, requests.get('/materials/Grass004.jpg').texture);
  assert.equal(road.map, requests.get('/materials/Asphalt012.jpg').texture);
  const variants = new Set(Array.from({ length: 30 }, (_, i) => materials.buildingFor(`building-${i}`).material));
  assert.equal(variants.size, 5);
  assert.equal(materials.buildingFor('building-1'), materials.buildingFor('building-1'));
  const disposed = [];
  for (const { texture } of requests.values()) {
    assert.equal(texture.wrapS, RepeatWrapping);
    assert.equal(texture.wrapT, RepeatWrapping);
    assert.equal(texture.colorSpace, SRGBColorSpace);
    texture.addEventListener('dispose', () => disposed.push(texture));
  }
  for (const material of [ground, road, materials.water, ...variants]) {
    material.addEventListener('dispose', () => disposed.push(material));
  }
  requests.get('/materials/Grass004.jpg').success();
  requests.get('/materials/Asphalt012.jpg').error();
  assert.equal(road.map, null);
  assert.equal(changes, 2);
  materials.dispose();
  assert.equal(new Set(disposed).size, 15);
});

test('vertical easing snaps to rising terrain and eases down using elapsed time', () => {
  let y = 0;
  for (let i = 1; i <= 120; i++) {
    const road = i / 60 * 31 * 0.1 + 0.055;
    const target = road + 0.025;
    y = easeCityDriveHeight(y, target, 1 / 60);
    assert.equal(y, target);
  }
  y = 8;
  for (let i = 0; i < 6; i++) y = easeCityDriveHeight(y, 0, 1 / 60);
  assert.ok(y > 0 && y < 8);
  assert.ok(Math.abs(y - easeCityDriveHeight(8, 0, 0.1)) < 1e-10);
  assert.equal(easeCityDriveHeight(7.999, 8, 1 / 60), 8);
  assert.equal(easeCityDriveHeight(8.001, 8, 1 / 60), 8);
});

test('the chassis pitches and rolls to seat all four tires without sinking during easing', () => {
  const state = { x: 20, z: 40, yaw: Math.PI / 3, y: 8 };
  const grade = (x, z) => state.y + 0.17 * (x - state.x) + 0.13 * (z - state.z);
  const clearances = ({ y, pitch, roll }) => [1.725, -1.305].flatMap(along =>
    [-0.905, 0.905].map(across => {
      const point = new Vector3(across, 0, along)
        .applyEuler(new Euler(pitch, state.yaw, roll, 'YXZ')).add(new Vector3(state.x, y, state.z));
      return point.y - grade(point.x, point.z);
    }));
  const level = { y: state.y, pitch: 0, roll: 0 };
  assert.ok(Math.min(...clearances(level)) < -0.186);
  const first = seatCityDrive(state, level, 1 / 60, grade);
  const settled = seatCityDrive(state, undefined, 0, grade);
  assert.ok(settled.pitch < 0 && settled.roll < 0);
  assert.ok(Math.abs(first.pitch) < Math.abs(settled.pitch));
  assert.ok(Math.abs(first.roll) < Math.abs(settled.roll));
  assert.ok(Math.min(...clearances(first)) >= -1e-10);
  assert.ok(clearances(settled).every(clearance => Math.abs(clearance) < 1e-10));
});

test('a sharp crest between the axles raises the floor just enough without tilting the car', () => {
  const midpoint = 0.21;
  const field = new Heightfield({
    extent: [-8, midpoint - 8, 8, midpoint + 8], columns: 2, rows: 3,
    heights: [0, 0, 2.4, 2.4, 0, 0],
  });
  const surface = (x, z) => field.sampleHeight(x, z) + 0.08;
  const state = { x: 0, z: 0, yaw: 0, y: surface(0, 0) };
  const previous = { y: 2.0255, pitch: 0, roll: 0 };
  const pose = seatCityDrive(state, previous, 1 / 60, surface);
  assert.ok(Math.abs(pose.y + 0.18 - surface(0, midpoint)) < 1e-10);
  assert.ok(Math.abs(pose.pitch) < 1e-10);
  assert.ok(Math.abs(pose.roll) < 1e-10);
});
