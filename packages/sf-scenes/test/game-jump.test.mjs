import assert from 'node:assert/strict';
import test from 'node:test';
import { seatCityDrive } from '../src/driving.mjs';
import { advanceJump, jumpCharge, jumpTilt, jumpTricks, launchJump } from '../src/game-jump.mjs';

const origin = { x: 0, y: 3, z: 0, speed: 8, yaw: Math.PI / 6, steering: 0 };
const flat = () => ({ y: 3, pitch: 0, roll: 0, surfaceY: 3 });
const noSpin = { pitch: 0, roll: 0 };

function fly(charge, input = noSpin, groundAt = flat) {
  let frame = { state: origin, jump: launchJump(groundAt(origin), charge) };
  let peak = frame.jump.y;
  for (let i = 1; i <= 180; i++) {
    frame = advanceJump(frame.state, frame.jump, input, 1 / 60, groundAt);
    peak = Math.max(peak, frame.jump.y);
    if (frame.landed) return { ...frame, peak, seconds: i / 60 };
  }
  assert.fail('car never landed');
}

test('holding longer charges a higher jump, and charge is capped', () => {
  assert.equal(jumpCharge(0), 0);
  assert.equal(jumpCharge(0.45), 0.5);
  assert.equal(jumpCharge(3), 1);
  const tap = fly(jumpCharge(0));
  const full = fly(jumpCharge(3));
  assert.ok(tap.peak > origin.y);
  assert.ok(full.peak > tap.peak + 5);
  assert.ok(full.seconds > tap.seconds);
});

test('arrows spin the car without steering or slowing its airborne path', () => {
  const frame = fly(1, { pitch: -1, roll: 1, throttle: -1, steer: 1 });
  assert.ok(frame.jump.pitchTurn < -2 * Math.PI);
  assert.ok(frame.jump.rollTurn > 2 * Math.PI);
  assert.equal(jumpTricks(frame.jump), 'KICKFLIP ×2 · BACKFLIP ×2');
  assert.equal(frame.state.speed, origin.speed);
  assert.equal(frame.state.yaw, origin.yaw);
  assert.ok(Math.abs(frame.state.x - Math.sin(origin.yaw) * origin.speed * frame.seconds) < 1e-10);
  assert.ok(Math.abs(frame.state.z - Math.cos(origin.yaw) * origin.speed * frame.seconds) < 1e-10);
});

test('landing re-seats all four wheels and levels an unfinished roll', () => {
  const surface = (x, z) => 3 + x * 0.05 + z * 0.08;
  const groundAt = pose => {
    const y = surface(pose.x, pose.z);
    return { ...seatCityDrive({ ...pose, y }, undefined, 0, surface), surfaceY: y };
  };
  const frame = fly(0.5, { pitch: 0, roll: 0.5 }, groundAt);
  assert.deepEqual(frame.ground, groundAt(frame.state));
  assert.equal(frame.state.y, surface(frame.state.x, frame.state.z));
  assert.notEqual(frame.ground.pitch, 0);
  assert.notEqual(frame.ground.roll, 0);
  const tilt = jumpTilt(frame.jump);
  assert.ok(Math.abs(Math.sin(tilt.pitch - frame.ground.pitch)) < 1e-10);
  assert.ok(Math.abs(Math.sin(tilt.roll - frame.ground.roll)) < 1e-10);
  assert.equal(jumpTricks(frame.jump), '');
});

test('airborne momentum does not take a car beyond the driveable surface', () => {
  const frame = fly(1, noSpin, ({ z }) => z <= 3 ? flat() : undefined);
  assert.ok(frame.state.z <= 3 && frame.state.z > 2.8);
  assert.equal(frame.state.y, origin.y);
});

test('a road rising faster than the jumping car keeps it above the wheel support', () => {
  const surface = (_x, z) => origin.y + Math.min(z, 2) * 0.32;
  const groundAt = pose => {
    const y = surface(pose.x, pose.z);
    return { ...seatCityDrive({ ...pose, y }, undefined, 0, surface), surfaceY: y };
  };
  const state = { ...origin, speed: 18, yaw: 0 };
  const jump = launchJump(groundAt(state), 0);
  const frame = advanceJump(state, jump, noSpin, 0.08, groundAt);
  const level = advanceJump(state, jump, noSpin, 0.08, () => groundAt(state));
  assert.ok(level.jump.y < frame.ground.y);
  assert.equal(frame.jump.y, frame.ground.y);
  assert.equal(frame.jump.velocityY, level.jump.velocityY);
  assert.ok(frame.jump.velocityY > 0);
  assert.equal(frame.landed, false);
  const climbing = advanceJump(frame.state, frame.jump, noSpin, 0.08, groundAt);
  const crest = advanceJump(climbing.state, climbing.jump, noSpin, 0.08, groundAt);
  assert.ok(crest.jump.y > crest.ground.y);
  assert.equal(crest.landed, false);
});
