import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { Group, Mesh, PlaneGeometry } from 'three';
import {
  advanceDrive,
  bridgeSurface,
  CAR_CAMERAS,
  DEFAULT_DRIVE_PARAMS,
  normalizeDriveParams,
} from '../src/driving.mjs';
import { carRigSource, driveRoute } from '../src/game-rig.mjs';
import { citySurface } from '../src/game-surface.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';

test('convertible accelerates, follows the surface, steers, brakes and reverses', () => {
  const origin = { x: 0, y: 3, z: 0, speed: 0, yaw: 0, steering: 0 };
  const uphill = (_x, z) => 3 + z * 0.1;
  const repeat = (state, input, steps) => {
    for (let i = 0; i < steps; i++) state = advanceDrive(state, input, 1 / 60, uphill);
    return state;
  };
  const forward = repeat(origin, { throttle: 1, steer: 0 }, 120);
  assert.ok(forward.z > 12);
  assert.equal(forward.x, 0);
  assert.equal(forward.y, uphill(forward.x, forward.z));
  const turning = repeat(forward, { throttle: 1, steer: 1 }, 24);
  assert.ok(turning.x > 0 && turning.yaw > 0);
  const stopped = repeat(turning, { throttle: 1, steer: 0, brake: true }, 60);
  assert.equal(stopped.speed, 0);
  const reversed = repeat(stopped, { throttle: -1, steer: 0 }, 60);
  assert.ok(reversed.speed < 0 && reversed.x < stopped.x);
});

test('slow frames advance the same driving time as 60 fps', () => {
  const run = fps => {
    let state = { x: 0, y: 0, z: 0, speed: 0, yaw: 0, steering: 0 };
    for (let i = 0; i < 2 * fps; i++) {
      state = advanceDrive(state, { throttle: 1, steer: 0.35 }, 1 / fps, () => 0);
    }
    return state;
  };
  const smooth = run(60), choppy = run(5);
  assert.ok(smooth.speed > 10);
  for (const field of ['x', 'z', 'speed', 'yaw']) {
    assert.ok(Math.abs(choppy[field] - smooth[field]) < 1e-6, field);
  }
});

test('bridge route starts on the generated road and prevents driving off the deck', async () => {
  const entries = await sceneEntries();
  const name = 'golden-gate-bridge';
  const { spawn, bridge } = driveRoute(name);
  const surface = bridgeSurface(bridge);
  assert.equal(surface(spawn.x, spawn.z), spawn.y);
  assert.equal(surface(...bridge.start), undefined);
  assert.equal(surface(spawn.x + bridge.halfWidth * 2, spawn.z), undefined);
  const stopped = advanceDrive({ ...spawn, speed: 4, steering: 0 }, { throttle: 1, steer: 0 }, 0.05, () => undefined);
  assert.equal(stopped.z, spawn.z);
  assert.equal(stopped.speed, 0);
  const frame = checkScene(name, await buildScene(name, entries.get(name), { offline: true }));
  assert.ok(frame.objects.some(({ path }) => path.endsWith('/golden-gate--road')));
  assert.ok(frame.objects.some(({ path }) => path.endsWith('/golden-gate--road-lines')));
});

test('city driving follows streamed road ribbons instead of sinking to the district ground', () => {
  const scene = new Group();
  const plane = (name, size, y) => {
    const object = new Mesh(new PlaneGeometry(size, size));
    object.name = name;
    object.rotation.x = -Math.PI / 2;
    object.position.y = y;
    scene.add(object);
    return object;
  };
  plane('/obj/district-ground', 20, 0.45).updateMatrixWorld();
  plane('building-1--roof', 10, 3).updateMatrixWorld();
  const surface = citySurface({ scene, getObject: name => scene.getObjectByName(name) });
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
  near(surface(0, 0), 0.51);
  const road = plane('street-market--seg-1', 10, 0.9);
  near(surface(0, 0), 0.96);
  near(surface(8, 8), 0.51);
  road.removeFromParent();
  near(surface(0, 0), 0.51);
  assert.equal(surface(11, 11), undefined);
});

test('all five Constructive3D cameras move and turn with the authored car rig', () => {
  const assertNear = (actual, expected) => {
    for (const [i, n] of expected.entries()) assert.ok(Math.abs(actual[i] - n) < 1e-5, `${actual} ≠ ${expected}`);
  };
  const pose = 's /obj/car-rig\nposition 10 20 30\nrotate 90 0 1 0';
  const compiled = compileScene({ path: 'ride.c3d', text: `${carRigSource()}\n${pose}` });
  assert.ok(!compiled.diagnostics, JSON.stringify(compiled.diagnostics));
  const frame = evaluateFrame(compiled.value, 0);
  assert.ok(!frame.diagnostics, JSON.stringify(frame.diagnostics));
  for (const { id, position: [x, y, z], target, position } of CAR_CAMERAS) {
    const object = frame.value.cameras.find(({ path }) => path === `/obj/car-${id}`);
    assert.equal(object.parent, '/obj/car-rig');
    assertNear(object.camera.position, [10 + z, 20 + y, 30 - x]);
    const [dx, dy, dz] = target.map((n, i) => n - position[i]);
    const length = Math.hypot(dx, dy, dz);
    assertNear(object.camera.direction, [dz / length, dy / length, -dx / length]);
  }
});

test('low-pass steering filter smooths input, respects speed sensitivity, and settles to zero', () => {
  const flat = () => 0;
  const start = { x: 0, y: 0, z: 0, speed: 12, yaw: 0, steering: 0 };
  const immediate = advanceDrive(start, { throttle: 0, steer: 1 }, 0.05, flat, { steerTau: 0, speedSensitivity: 0 });
  const filtered = advanceDrive(start, { throttle: 0, steer: 1 }, 0.05, flat, { steerTau: 0.25, speedSensitivity: 0 });
  assert.ok(filtered.steering > 0 && filtered.steering < immediate.steering);

  const slowTurn = advanceDrive({ ...start, speed: 2 }, { throttle: 0, steer: 1 }, 0.5, flat, { steerTau: 0.05, speedSensitivity: 0.5 });
  const fastTurn = advanceDrive({ ...start, speed: 28 }, { throttle: 0, steer: 1 }, 0.5, flat, { steerTau: 0.05, speedSensitivity: 0.5 });
  assert.ok(fastTurn.steering < slowTurn.steering);

  let released = filtered;
  for (let i = 0; i < 180; i++) {
    released = advanceDrive(released, { throttle: 0, steer: 0 }, 1 / 60, flat, { steerTau: 0.18 });
  }
  assert.equal(released.steering, 0);

  const clamped = normalizeDriveParams({ steerTau: -5, maxSteerDeg: 999, topSpeedMph: 'bad' });
  assert.equal(clamped.steerTau, 0);
  assert.equal(clamped.maxSteerDeg, 45);
  assert.equal(clamped.topSpeedMph, DEFAULT_DRIVE_PARAMS.topSpeedMph);
});
