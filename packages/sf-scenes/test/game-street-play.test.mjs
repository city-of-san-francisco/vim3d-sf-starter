import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { buildDriveRoadNetwork, driveLanePose } from '../src/drive-road-network.mjs';
import { createDriveTraffic } from '../src/drive-traffic.mjs';
import { bridgeSurface, bridgeWalkingSurface } from '../src/driving.mjs';
import { carFootprintRadius, carLocal, clearResetPose, DOOR_SECONDS, doorApproach, doorTransition, exitAt, nearbyVehicle, walkStep } from '../src/game-on-foot.mjs';
import { driveRoute } from '../src/game-rig.mjs';
import { citySurface } from '../src/game-surface.mjs';
import { advanceFixedWaymo } from '../src/game-waymo.mjs';
import { CarAsset } from '../src/vehicles/car-asset.mjs';
import { createCarVisual } from '../src/vehicles/car-visual.mjs';

test('driver and passenger doors swing outward on fixed front pivots, carrying translucent glass', () => {
  const asset = new CarAsset({ type: 'waymo-i-pace', occupants: false }, { doors: true });
  const view = createCarVisual(asset, { lamps: false });
  for (const [side, door] of Object.entries(asset.model.doors)) {
    const group = view.root.getObjectByName(`door-${side}`);
    const glass = group.children.find(mesh => mesh.material.transparent);
    assert.ok(glass && glass.material.opacity < 1);
    const rear = new Vector3(0, 0, door.centerZ - door.hinge[2]);
    const closed = group.localToWorld(rear.clone());
    const hinge = group.getWorldPosition(new Vector3());
    view.setDoor(side, 1);
    const open = group.localToWorld(rear.clone());
    assert.ok((open.x - closed.x) * door.side > 0.4);
    assert.deepEqual(group.getWorldPosition(new Vector3()), hinge);
    view.setDoor(side, 0);
    assert.deepEqual(group.localToWorld(rear), closed);
  }
  view.dispose();
});

test('walking and running use the surface and find the actual nearby door', () => {
  const state = { x: 0, y: 0, z: 0, yaw: 0, travel: 0 };
  const step = (run, surface = () => 3) => walkStep(state, { forward: 1, turn: 0, run }, 0.2, surface);
  assert.equal(step(false).gait, 'walk');
  assert.equal(step(true).gait, 'run');
  assert.ok(step(true).z > step(false).z);
  assert.equal(step(true).y, 3);
  assert.equal(step(true, () => undefined).z, 0);
  const model = new CarAsset({ type: 'coastal-convertible' }, { doors: true }).model;
  const car = { x: -12, z: 9, yaw: Math.PI / 3 }, doors = model.doors;
  const point = doorApproach(car, doors.passenger);
  assert.deepEqual(nearbyVehicle(point, [car], () => doors), { vehicle: car, side: 'passenger' });
  assert.equal(nearbyVehicle(state, [car], () => doors), undefined);
});

test('door transition leads with the swing, hops across the sill, then shuts', () => {
  assert.deepEqual(doorTransition(0, true), { openness: 0, progress: 0, hop: 0, done: false });
  const mid = doorTransition(DOOR_SECONDS / 2, true);
  assert.equal(mid.openness, 1);
  assert.ok(mid.hop > 0.15);
  assert.equal(doorTransition(DOOR_SECONDS / 2, false).progress, 1 - mid.progress);
  const end = doorTransition(DOOR_SECONDS, false);
  assert.equal(end.openness, 0);
  assert.equal(end.progress, 0);
  assert.equal(end.done, true);
});

test('Waymo exits onto the bridge deck past the driving limit, but not beyond the deck', () => {
  const { doors } = new CarAsset({ type: 'waymo-i-pace' }, { doors: true }).model;
  const { spawn: { yaw }, bridge } = driveRoute('golden-gate-bridge');
  const [x, z] = bridge.end;
  const drive = bridgeSurface(bridge), walk = bridgeWalkingSurface(bridge);
  const pose = (across, along) => ({ ...carLocal({ x, z, yaw }, across, along), yaw });
  const stopped = pose(0, -2.76);
  assert.equal(drive(stopped.x, stopped.z), bridge.y);
  assert.equal(exitAt(stopped, doors, 'passenger', drive), undefined);
  const exit = exitAt(stopped, doors, 'passenger', walk);
  assert.equal(exit?.side, 'passenger');
  const step = walkStep({ ...exit.point, yaw, travel: 0 }, { forward: 1, turn: 0, run: false }, 0.08, walk);
  assert.ok(step.travel > 0);
  const walkway = exitAt(pose(-bridge.deckHalfWidth + 1, -5), doors, 'passenger', walk);
  assert.equal(walkway?.side, 'driver');
  assert.equal(walkway.point.y, bridge.walkwayY);
  assert.equal(exitAt(pose(0, -0.1), doors, 'passenger', walk), undefined);
});

test('resetting the Waymo leaves the parked starter car at spawn without overlap', () => {
  const spawn = { x: 0, z: 0, y: 0, yaw: 0 };
  const radius = type => carFootprintRadius(new CarAsset({ type }).model.spec.body);
  const starter = { ...spawn, radius: radius('coastal-convertible') };
  const waymo = radius('waymo-i-pace');
  assert.deepEqual(clearResetPose(spawn, waymo, [], () => 0), spawn);
  const reset = clearResetPose(spawn, waymo, [starter], (_x, z) => z >= 0 ? 2 : undefined);
  assert.ok(reset.z >= starter.radius + waymo);
  assert.equal(reset.y, 2);
  assert.equal(clearResetPose(spawn, waymo, [starter], () => undefined), undefined);
});

test('Market Street passenger driving stops at the road edge even when bare ground continues', () => {
  const scene = new Group(), material = new MeshBasicMaterial();
  const ground = new Mesh(new PlaneGeometry(100, 100), material);
  const road = new Mesh(new PlaneGeometry(4, 6), material);
  ground.rotation.x = road.rotation.x = -Math.PI / 2;
  road.position.y = 0.45;
  road.name = 'street-market--seg-1';
  scene.add(ground, road);
  scene.updateMatrixWorld(true);
  const adapter = { scene, getObject: () => ground };
  const groundSurface = citySurface(adapter);
  const roadSurface = citySurface(adapter, { roadOnly: true });
  const start = { x: 0, z: 2.5, yaw: 0, speed: 0, y: 0.51 };
  const onRoad = advanceFixedWaymo(start, 0.08, roadSurface);
  assert.ok(onRoad.z > start.z);
  assert.equal(advanceFixedWaymo(onRoad, 0.08, roadSurface).speed, 0);
  assert.equal(advanceFixedWaymo(onRoad, 0.08, roadSurface).z, onRoad.z);
  assert.ok(advanceFixedWaymo(onRoad, 0.08, groundSurface).z > 3);
});

test('a claimed NPC leaves traffic and can continue along the same road under autopilot', () => {
  const fleet = createDriveTraffic({ seed: 41, count: 2, radius: 80 });
  fleet.setTiles([{ roads: [{ points: [[0, -100], [0, 0], [0, 100]], direction: 'F' }] }]);
  const cars = fleet.update(0, 0, 0);
  const car = cars.reduce((rear, curr) => curr.z < rear.z ? curr : rear);
  assert.ok(fleet.claim(car));
  assert.equal(fleet.claim(car), false);
  assert.ok(!fleet.cars.includes(car));
  const advance = fleet.createAutopilot(car, () => 2);
  const pose = advance({ x: car.x, y: 0, z: car.z, yaw: car.yaw }, 0.25);
  assert.ok(pose.z > car.z);
  assert.equal(pose.y, 2);
  assert.ok(pose.speed > 0);
});

test('Waymo returns in the opposite lane at a two-way dead end', () => {
  const tiles = [{ roads: [{ points: [[0, 0], [0, 40]] }] }];
  const fleet = createDriveTraffic({ seed: 41, count: 0, radius: 80 });
  fleet.setTiles(tiles);
  fleet.update(0, 0, 0);
  const edge = buildDriveRoadNetwork(tiles).edges.get('0/0>0/160');
  const start = { ...driveLanePose(edge, 30), edge, distance: 30, y: 0 };
  const advance = fleet.createAutopilot(start, () => 0);
  let pose = start;
  for (let i = 0; i < 70; i++) pose = advance(pose, 0.08);
  assert.ok(pose.z < 30 && pose.x > 0);
  assert.ok(Math.cos(pose.yaw) < -0.99);
});
