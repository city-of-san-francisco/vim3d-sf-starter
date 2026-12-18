import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { HalfFloatType, UnsignedByteType } from 'three';
import { skylineLandmarks } from '../scenes/salesforce-skyline-equalizer/landmarks.mjs';
import { audibleScoreTime, audioAtFrame, echoFrames, fps, frameCount } from '../scenes/salesforce-skyline-equalizer/score.mjs';
import { createWater, supportsHalfFloatTargets } from '../scenes/salesforce-skyline-equalizer/water.mjs';

const path = new URL('../scenes/salesforce-skyline-equalizer/skyline.c3d', import.meta.url);
const text = await readFile(path, 'utf8');

function result({ value, diagnostics }) {
  assert.equal(diagnostics, undefined, JSON.stringify(diagnostics));
  return value;
}

const landmarks = skylineLandmarks();
const scene = result(compileScene({ path: 'skyline.c3d', text }, {
  fps, frameCount, readFile: name => name === 'landmarks.inc' ? landmarks : null,
}));
const snapshot = (frame, audio = audioAtFrame(frame)) => result(evaluateFrame(scene, frame, { audio }));
const object = (sample, name) => {
  const entry = sample.objects.find(({ path }) => path === `/obj/${name}`);
  assert.ok(entry, `missing object ${name}`);
  return entry.parameters;
};
const approximately = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('water uses a byte render target if neither float color-buffer extension is available', () => {
  for (const extension of [undefined, 'EXT_color_buffer_half_float', 'EXT_color_buffer_float']) {
    const water = createWater(supportsHalfFloatTargets({ has: name => name === extension }));
    assert.equal(water.getRenderTarget().texture.type, extension ? HalfFloatType : UnsignedByteType);
    water.dispose();
    water.geometry.dispose();
  }
});

test('soundtrack clock compensates for output and base latency without going before the playback offset', () => {
  const context = { currentTime: 10.5, outputLatency: 0.1, baseLatency: 0.05 };
  approximately(audibleScoreTime(context, 10, 2), 2.35);
  assert.equal(audibleScoreTime(context, 10.4, 2), 2);
  approximately(audibleScoreTime({ ...context, baseLatency: undefined }, 10, 2), 2.4);
  assert.equal(audibleScoreTime({ currentTime: 10.5 }, 10, 2), 2.5);
  assert.equal(audibleScoreTime({ currentTime: 10.5, outputLatency: -0.1 }, 10, 2), 2.5);
});

test('Spec 2 audio ports drive crown bands, Ohana Floor and Transamerica beacon', () => {
  const sample = snapshot(0, {
    '/audio/spectrum': { bass: 0.6, mid: 0.2, high: 0.3 },
    '/audio/level': { rms: 0.5 },
  });
  assert.deepEqual({ ...sample.channels }, {
    '/ch/crown-low/value': 0.6,
    '/ch/crown-mid/value': 0.2,
    '/ch/crown-high/value': 0.3,
    '/ch/floor-glow/value': 0.5,
    '/ch/beacon-pulse/value': 0.37,
  });
  approximately(object(sample, 'salesforce-crown-canvas-blue').emisb, 0.38 + 4.8 * 0.6);
  approximately(object(sample, 'salesforce-crown-canvas-magenta').emisr, 0.38 + 4.65 * 0.2);
  approximately(object(sample, 'salesforce-crown-canvas-cyan').emisg, 0.28 + 3.9 * 0.3);
  approximately(object(sample, 'salesforce-ohana-floor-glow').emisr, 0.25 + 3.25 * 0.5);
  approximately(object(sample, 'salesforce-ohana-reveal').emisr, 0.06 * object(sample, 'salesforce-ohana-floor-glow').emisr);
  approximately(object(sample, 'transamerica-crown-lantern').emisr, 0.24 + 3.8 * 0.37);
});

test('object refs relay the crown bass pulse 6 and 12 frames later, including across the loop seam', () => {
  assert.deepEqual(echoFrames, { near: 6, far: 12 });
  const first = snapshot(0);
  const near = snapshot(6);
  const far = snapshot(12);
  assert.ok(first.channels['/ch/crown-low/value'] > near.channels['/ch/crown-low/value']);
  assert.ok(object(near, 'fremont-crown').emisb > object(first, 'fremont-crown').emisb);
  assert.ok(object(far, 'california-crown').emisb > object(near, 'california-crown').emisb);
  for (const frame of [0, 1, 6, 12, 52, frameCount - 1]) {
    const sample = snapshot(frame);
    const before = offset => snapshot((frame - offset + frameCount) % frameCount).channels['/ch/crown-low/value'];
    approximately(object(sample, 'salesforce-echo-near').tx, before(6));
    approximately(object(sample, 'salesforce-echo-far').tx, before(12));
    approximately(object(sample, 'fremont-crown').emisb, 0.08 + 2.15 * before(6));
    approximately(object(sample, 'california-crown').emisb, 0.07 + 1.54 * before(12));
  }
});
