import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { createDriveCameraRig, DRIVE_CAMERAS } from '../src/game-camera.mjs';
import { ARCHETYPES, BODY_STYLES } from '../src/vehicles/catalog.mjs';

const car = BODY_STYLES[ARCHETYPES['coastal-convertible'].body];
const van = BODY_STYLES[ARCHETYPES['illuminate-sprinter'].body];
const flat = () => 0;

test('orbit stays aimed at the driven vehicle and retains its angle after turning and switching views', () => {
  assert.deepEqual(DRIVE_CAMERAS.slice(5).map(({ id }) => id), ['wide-chase', 'rear-quarter', 'orbit']);
  const rig = createDriveCameraRig(flat);
  const carPosition = new Vector3(20, 1, 30);
  const orbit = rig.get('orbit');
  rig.update('orbit', carPosition, 0, car, 0);
  const initial = orbit.position.clone();
  rig.drag(155, 25);
  rig.update('orbit', carPosition, 0, car, 0);
  assert.notDeepEqual(orbit.position, initial);
  const local = orbit.position.clone().sub(carPosition);

  rig.update('wide-chase', carPosition, 0, car, 0);
  rig.resetFollow();
  carPosition.set(-13, 5, 42);
  const yaw = Math.PI / 2;
  rig.update('orbit', carPosition, yaw, car, 5);
  const expected = local.applyAxisAngle(new Vector3(0, 1, 0), yaw).add(carPosition);
  assert.ok(orbit.position.distanceTo(expected) < 1e-9);
  const target = carPosition.clone().add(new Vector3(0, car.heightM * 0.54, 0));
  assert.ok(orbit.getWorldDirection(new Vector3()).distanceTo(target.sub(orbit.position).normalize()) < 1e-9);
});

test('all three new views pull back for a large vehicle', () => {
  const rig = createDriveCameraRig(flat);
  const position = new Vector3();
  for (const id of ['wide-chase', 'rear-quarter', 'orbit']) {
    const camera = rig.get(id);
    rig.resetFollow();
    rig.update(id, position, 0, car, 0);
    const carDistance = camera.position.length();
    rig.resetFollow();
    rig.update(id, position, 0, van, 0);
    assert.ok(camera.position.length() > carDistance * 1.25, id);
  }
});

test('low rear quarter fits the Sprinter in portrait and clears the desktop driving HUD', () => {
  const rig = createDriveCameraRig(flat);
  const camera = rig.get('rear-quarter');
  const yaw = Math.PI / 3;
  const up = new Vector3(0, 1, 0);
  for (const [width, height, leftEdge] of [[1280, 800, 16 + 360], [768, 1024, 0]]) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    rig.update('rear-quarter', new Vector3(), yaw, van, 0);
    camera.updateMatrixWorld();
    for (const x of [-van.widthM / 2, van.widthM / 2]) {
      for (const y of [0, van.heightM]) {
        for (const z of [-van.lengthM / 2, van.lengthM / 2]) {
          const corner = new Vector3(x, y, z).applyAxisAngle(up, yaw).project(camera);
          const pixelX = (corner.x + 1) * width / 2;
          assert.ok(pixelX > leftEdge && pixelX < width, `projected x: ${pixelX}`);
          assert.ok(Math.abs(corner.y) < 1, `projected y: ${corner.y}`);
        }
      }
    }
  }
});

test('orbit zoom has near and far limits, and low angles clear the ground at the camera', () => {
  const surface = (_x, z) => z < -2 ? 4 : 0;
  const rig = createDriveCameraRig(surface);
  const orbit = rig.get('orbit');
  const position = new Vector3();
  rig.drag(0, -800);
  rig.update('orbit', position, 0, car, 0);
  const radius = () => Math.hypot(orbit.position.x, orbit.position.z);
  assert.equal(orbit.position.y, 4.45);
  const start = radius();
  rig.zoom(-10000);
  rig.update('orbit', position, 0, car, 0);
  const near = radius();
  assert.ok(near < start);
  rig.zoom(-10000);
  rig.update('orbit', position, 0, car, 0);
  assert.equal(radius(), near);
  rig.zoom(10000);
  rig.update('orbit', position, 0, car, 0);
  const far = radius();
  assert.ok(far > start);
  rig.zoom(10000);
  rig.update('orbit', position, 0, car, 0);
  assert.equal(radius(), far);
});

test('orbit eases vertical movement while keeping the vehicle in view', () => {
  const rig = createDriveCameraRig(flat);
  const orbit = rig.get('orbit');
  const position = new Vector3();
  rig.update('orbit', position, 0, car, 0);
  const initialY = orbit.position.y;
  position.y = 8;
  rig.update('orbit', position, 0, car, 0, 1 / 60);
  assert.ok(orbit.position.y > initialY && orbit.position.y < initialY + 8);
  assert.equal(rig.settling, true);
  for (let i = 0; i < 60; i++) rig.update('orbit', position, 0, car, 0, 1 / 60);
  assert.equal(rig.settling, false);
  assert.ok(Math.abs(orbit.position.y - initialY - 8) < 1e-9);
});

test('a parked orbit camera clears newly loaded ground without advancing follow time', () => {
  let loaded = false;
  const rig = createDriveCameraRig((x, z) => loaded && z < -2 ? 5 : 0);
  const orbit = rig.get('orbit');
  const position = new Vector3(3, 0, 4);
  rig.drag(0, -100);
  rig.update('orbit', position, 0, car, 0);
  const { x, y, z } = orbit.position;
  assert.ok(z < -2);
  assert.equal(y, 0.45);
  assert.equal(rig.settling, false);

  loaded = true;
  rig.update('orbit', position, 0, car, 0);
  assert.deepEqual(orbit.position.toArray(), [x, 5.45, z]);
  assert.equal(rig.settling, false);
});
