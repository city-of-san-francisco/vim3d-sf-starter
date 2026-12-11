import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Matrix4 } from 'three';
import { buildDriveRoadNetwork, driveLanePose, nextDriveEdge } from '../src/drive-road-network.mjs';
import { createDriveStreetlights, driveLampPlacements } from '../src/drive-streetlights.mjs';
import { createDriveTraffic, TRAFFIC_CREW_COUNT } from '../src/drive-traffic.mjs';
import { createDriveTrafficView } from '../src/drive-traffic-view.mjs';
import { CAR_TYPES } from '../src/vehicles/car-asset.mjs';

const road = (points, direction, streetClass = '5') => ({ points, direction, streetClass });
const grid = [{ roads: Array.from({ length: 6 }, (_, i) => road([[0, 20 + 40 * i], [320, 20 + 40 * i]])) }];

test('network joins streamed pieces, obeys one-way roads and rounds turns between right-side lanes', () => {
  const network = buildDriveRoadNetwork([
    { roads: [road([[0, 0], [20, 0]], 'F')] },
    { roads: [road([[20, 40], [20, 0]], 'T')] },
  ]);
  assert.equal(network.edges.size, 2);
  const [incoming, outgoing] = [...network.edges.values()];
  assert.equal(nextDriveEdge(incoming, network, () => 0), outgoing);
  assert.equal(nextDriveEdge(outgoing, network, () => 0), undefined);
  assert.equal(driveLanePose(incoming, 8).z, 1.95);
  assert.equal(driveLanePose(outgoing, 20).x, 18.05);
  assert.deepEqual(driveLanePose(incoming, incoming.length, undefined, outgoing),
    driveLanePose(outgoing, 0, incoming));
});

test('seeded traffic rotates through the complete fleet and retires distant or unloaded cars', () => {
  const spawn = seed => {
    const traffic = createDriveTraffic({ seed, count: CAR_TYPES.length, radius: 125 });
    traffic.setTiles(grid);
    return { traffic, cars: traffic.update(160, 120, 0) };
  };
  const a = spawn(12), b = spawn(12), c = spawn(43);
  const poses = cars => cars.map(({ type, x, z }) => [type, x, z]);
  assert.deepEqual(poses(a.cars), poses(b.cars));
  assert.deepEqual(a.cars.map(car => car.crew), b.cars.map(car => car.crew));
  assert.ok(new Set(a.cars.map(car => car.crew)).size > 1);
  assert.notDeepEqual(poses(a.cars), poses(c.cars));
  assert.deepEqual(new Set(a.cars.map(({ type }) => type)), new Set(CAR_TYPES));
  assert.ok(a.cars.every(({ x, z }) => Math.hypot(x - 160, z - 120) <= 125));
  assert.equal(a.traffic.update(1000, 1000, 0.5).length, 0);
  b.traffic.setTiles([]);
  assert.equal(b.traffic.update(160, 120, 0).length, 0);
});

test('real elapsed time moves the same distance at two frames per second and regular frames', () => {
  function advance(frames) {
    const traffic = createDriveTraffic({ seed: 10, count: 1, radius: 50 });
    traffic.setTiles([{ roads: [road([[0, 0], [300, 0]], 'F')] }]);
    const [car] = traffic.update(150, 0, 0);
    const start = car.x;
    for (let i = 0; i < frames; i++) traffic.update(150, 0, 1 / frames);
    return car.x - start;
  }
  assert.ok(advance(2) > 7);
  assert.ok(Math.abs(advance(2) - advance(60)) < 1e-6);
});

test('rendering prebuilds all crew batches and removes them on disposal', () => {
  const scene = new Group();
  const fleet = createDriveTrafficView(scene, { radius: 125, count: CAR_TYPES.length, seed: 12 }, () => 3);
  const { children: batches } = scene.children[0];
  assert.equal(batches.filter(mesh => !mesh.name.includes('--')).length, CAR_TYPES.length * TRAFFIC_CREW_COUNT);
  assert.ok(batches.every(mesh => mesh.isInstancedMesh && mesh.count === 0));
  const prebuilt = [...batches];
  fleet.setTiles(grid);
  fleet.update(160, 120, 0);
  assert.deepEqual(batches, prebuilt);
  assert.equal(batches.filter(mesh => mesh.count === 1 && !mesh.name.includes('--')).length, CAR_TYPES.length);
  fleet.update(1000, 120, 1);
  assert.ok(batches.every(mesh => mesh.count === 0));
  fleet.update(160, 120, 0);
  assert.deepEqual(batches, prebuilt);
  assert.equal(batches.filter(mesh => mesh.count === 1 && !mesh.name.includes('--')).length, CAR_TYPES.length);
  fleet.dispose();
  assert.equal(scene.children.length, 0);
});

test('traffic suspension moves the instanced body independently of the grounded wheels', () => {
  const scene = new Group();
  let surface = 0;
  const fleet = createDriveTrafficView(scene, { radius: 125, count: 1, seed: 12 }, () => surface);
  try {
    fleet.setTiles(grid);
    fleet.update(160, 120, 0);
    const batches = scene.children[0].children.filter(mesh => mesh.count);
    const body = batches.find(mesh => !mesh.name.includes('--'));
    const wheels = batches.find(mesh => mesh.name.endsWith('--wheels'));
    const height = mesh => {
      const m = new Matrix4();
      mesh.getMatrixAt(0, m);
      return m.elements[13];
    };
    assert.equal(height(body), height(wheels));
    surface = 0.05;
    fleet.update(160, 120, 0.02);
    assert.ok(Math.abs(height(wheels) - surface) < 1e-6);
    assert.ok(height(body) < height(wheels));
    fleet.update(160, 120, 1);
    assert.ok(Math.abs(height(body) - height(wheels)) < 1e-5);
  } finally {
    fleet.dispose();
  }
});

test('streetlights have seeded spacing and styles, follow the terrain and batch into two meshes', () => {
  const tile = { key: '0/0', roads: grid[0].roads, buildings: [], heightAt: x => x / 50 };
  const lamps = driveLampPlacements(tile, 33);
  assert.deepEqual(lamps, driveLampPlacements(tile, 33));
  assert.notDeepEqual(lamps, driveLampPlacements(tile, 34));
  assert.equal(new Set(lamps.map(({ style }) => style)).size, 3);
  assert.ok(lamps.every(({ x, y, z }) => x > 0 && x < 320 && z > 0 && z < 320 && y === x / 50));
  const { x, z } = lamps[0];
  const footprint = [[[x - 1, z - 1], [x + 1, z - 1], [x + 1, z + 1], [x - 1, z + 1], [x - 1, z - 1]]];
  assert.ok(!driveLampPlacements({ ...tile, buildings: [footprint] }, 33).some(lamp => lamp.x === x && lamp.z === z));
  const group = new Group(), lights = createDriveStreetlights();
  lights.add(group, lamps);
  assert.deepEqual(group.children.map(mesh => mesh.name), ['lamp-posts', 'lamp-lenses']);
  for (const mesh of group.children) mesh.geometry.dispose();
  lights.dispose();
});
