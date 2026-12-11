import assert from 'node:assert/strict';
import test from 'node:test';
import { Camera, Vector3 } from 'three';
import { CarAsset } from '../src/vehicles/car-asset.mjs';
import { createCarVisual } from '../src/vehicles/car-visual.mjs';

const rest = { y: 0, pitch: 0, roll: 0 };
const step = { y: 0.015, pitch: 0.01, roll: -0.008 };

test('car suspension settles at the same rate with fine or coarse elapsed steps', () => {
  for (const dampingRatio of [0.9, 1]) {
    const asset = new CarAsset({ suspension: { dampingRatio } });
    function advance(frames, elapsed) {
      const spring = asset.createSuspension();
      spring.update(rest, 0);
      spring.update(step, 0);
      let pose;
      for (let i = 0; i < frames; i++) pose = spring.update(step, elapsed / frames);
      return pose;
    }
    const coarse = advance(1, 0.5), fine = advance(30, 0.5);
    for (const axis of Object.keys(rest)) assert.ok(Math.abs(coarse[axis] - fine[axis]) < 1e-9);
    assert.notEqual(coarse.y, rest.y);
    assert.deepEqual(advance(4, 2), step);
  }
});

test('a changing ground target retains suspension lag at 2 FPS', () => {
  const asset = new CarAsset();
  const peak = { y: 0.15, pitch: 0.03, roll: -0.02 };
  function advance(fps) {
    const spring = asset.createSuspension();
    spring.update(rest, 0);
    let pose;
    for (let frame = 1; frame <= fps; frame++) {
      const progress = frame / fps;
      pose = spring.update({ y: peak.y * progress, pitch: peak.pitch * progress, roll: peak.roll * progress }, 1 / fps);
    }
    return pose;
  }
  const coarse = advance(2), fine = advance(60);
  assert.ok(peak.y - coarse.y > 0.01, 'body still visibly trails the ground target');
  for (const axis of Object.keys(peak)) assert.ok(Math.abs(coarse[axis] - fine[axis]) < 1e-6, axis);
});

test('suspension limits travel on terrain jumps and starts settled after reset', () => {
  const asset = new CarAsset({ suspension: { travelM: 0.035, tiltRadians: 0.02 } });
  const spring = asset.createSuspension();
  const bump = { y: 3, pitch: 0.29, roll: -0.42 };
  spring.update(rest, 0);
  for (const elapsed of [0.016, 0.5, 0.33, 8]) {
    const pose = spring.update(bump, elapsed);
    assert.ok(Math.abs(pose.y - bump.y) <= 0.035 + 1e-9);
    assert.ok(Math.abs(pose.pitch - bump.pitch) <= 0.02 + 1e-9);
    assert.ok(Math.abs(pose.roll - bump.roll) <= 0.02 + 1e-9);
  }
  spring.reset();
  assert.deepEqual(spring.update(rest, 0), rest);
  assert.ok(new CarAsset({ type: 'mission-van' }).model.spec.suspension.stiffness < asset.model.spec.suspension.stiffness);
  assert.throws(() => asset.configure({ suspension: { dampingRatio: 0 } }), /dampingRatio/);
});

test('the visual spring moves the body and lights but not wheels, root or camera', () => {
  const asset = new CarAsset({ type: 'coastal-convertible', occupants: true });
  const visual = createCarVisual(asset);
  const { root } = visual;
  const camera = new Camera();
  root.add(camera);
  const body = root.getObjectByName('sprung-body');
  const grounded = root.getObjectByName('grounded-parts');
  const wheels = asset.model.meshes.filter(({ part }) => part === 'wheels');
  assert.ok(wheels.some(({ name }) => name.endsWith('--trim')));
  assert.ok(wheels.some(({ name }) => name.endsWith('--tire')));
  const groundedBefore = grounded.children.map(mesh => mesh.getWorldPosition(new Vector3()));
  try {
    visual.updateSuspension(rest, 0);
    assert.equal(visual.updateSuspension(step, 0.016), true);
    assert.ok(body.position.y < 0);
    assert.notEqual(body.rotation.x, 0);
    assert.ok(body.getObjectByName('car-headlight-beam'));
    assert.deepEqual(grounded.children.map(mesh => mesh.getWorldPosition(new Vector3())), groundedBefore);
    assert.deepEqual(camera.getWorldPosition(new Vector3()).toArray(), [0, 0, 0]);
    assert.deepEqual(root.position.toArray(), [0, 0, 0]);
    visual.resetSuspension();
    visual.updateSuspension(step, 0);
    assert.equal(body.position.y, 0);
  } finally {
    visual.dispose();
  }
});
