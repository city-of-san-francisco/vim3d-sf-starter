import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceDrive } from '../src/driving.mjs';
import { createMinimap, minimapHeading, projectMinimap } from '../src/game-minimap.mjs';

test('the minimap projects east to the right and north to the top of the canvas', () => {
  const center = { x: -35, z: 280 };
  const project = point => projectMinimap(point, center, 200, 160, 0.5);
  assert.deepEqual(project([-35, 280]), [100, 80]);
  assert.deepEqual(project([5, 280]), [120, 80]);
  assert.deepEqual(project([-35, 240]), [100, 60]);
});

test('the heading points where the car moves under forward throttle', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 1]) {
    const [dx, dz] = minimapHeading(yaw);
    const { x, z } = advanceDrive({ x: 0, y: 0, z: 0, yaw, speed: 0, steering: 0 },
      { throttle: 1, steer: 0, brake: false }, 0.04, () => 0);
    const length = Math.hypot(x, z);
    assert.ok(length > 0);
    assert.ok(Math.abs(dx - x / length) < 1e-12);
    assert.ok(Math.abs(dz - z / length) < 1e-12);
  }
});

test('the minimap draws a HiDPI grid, spawn and heading with no loaded tiles', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const canvas = { clientWidth: 192, clientHeight: 192, getContext: () => ctx };
  const minimap = createMinimap(canvas);
  minimap.draw({ x: 0, z: 0, yaw: Math.PI }, { x: 50, z: 50 }, undefined, 2);
  assert.equal(canvas.width, 384);
  assert.equal(canvas.height, 384);
  assert.ok(calls.some(([name, x, y]) => name === 'arc' && x === 116 && y === 116));
  assert.ok(calls.some(([name, x, y]) => name === 'moveTo' && x === 96 && y === 86));
  assert.ok(calls.some(([name, value]) => name === 'fillText' && value === 'N'));
  const count = calls.length;
  minimap.draw({ x: 0, z: 0, yaw: Math.PI }, { x: 50, z: 50 }, [], 2);
  assert.equal(calls.length, count);
  minimap.resetTrail();
  minimap.draw({ x: 0, z: 0, yaw: Math.PI }, undefined, [], 2);
  assert.ok(calls.length > count);
});

test('the minimap does nothing if the drawing context or usable pose is unavailable', () => {
  const canvas = { clientWidth: 190, clientHeight: 190, getContext: () => null };
  createMinimap(canvas).draw({ x: 0, z: 0, yaw: 0 });
  assert.equal(canvas.width, undefined);
  canvas.getContext = () => ({});
  createMinimap(canvas).draw({ x: 0, z: 0, yaw: NaN });
  assert.equal(canvas.width, undefined);
});

test('a smaller span zooms the minimap to show fewer meters at the same size', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const canvas = { clientWidth: 180, clientHeight: 180, getContext: () => ctx };
  createMinimap(canvas, { span: 300 }).draw({ x: 0, z: 0, yaw: 0 }, { x: 100, z: 0 });
  assert.deepEqual(calls.find(([name]) => name === 'scale'), ['scale', 0.6, 0.6]);
  assert.deepEqual(calls.find(([name]) => name === 'arc'), ['arc', 150, 90, 4, 0, 2 * Math.PI]);
});
