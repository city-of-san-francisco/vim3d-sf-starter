import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { audibleScoreTime, audioAtFrame, echoFrames, fps, frameCount } from '../scenes/salesforce-skyline-equalizer/score.mjs';

const path = new URL('../scenes/salesforce-skyline-equalizer/skyline.vim3d', import.meta.url);
const text = await readFile(path, 'utf8');

function result({ value, diagnostics }) {
  assert.equal(diagnostics, undefined, JSON.stringify(diagnostics));
  return value;
}

const scene = result(compileScene({ path: path.pathname, text }, { fps, frameCount }));
const snapshot = (frame, audio = audioAtFrame(frame)) => result(evaluateFrame(scene, frame, { audio }));
const object = (sample, name) => {
  const entry = sample.objects.find(({ path }) => path === `/obj/${name}`);
  assert.ok(entry, `missing object ${name}`);
  return entry.parameters;
};
const approximately = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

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
  approximately(object(sample, 'led-crown-low').emisb, 0.065 + 1.5 * 0.6);
  approximately(object(sample, 'led-crown-mid').emisr, 0.035 + 1.45 * 0.2);
  approximately(object(sample, 'led-crown-high').emisg, 0.042 + 1.05 * 0.3);
  approximately(object(sample, 'ohana-floor').emisr, 0.06 + 1.6 * 0.5);
  assert.equal(object(sample, 'ohana-floor-east').emisr, object(sample, 'ohana-floor').emisr);
  approximately(object(sample, 'transamerica-beacon').emisr, 0.11 + 1.65 * 0.37);
});

test('object refs relay the crown bass pulse 6 and 12 frames later, including across the loop seam', () => {
  assert.deepEqual(echoFrames, { near: 6, far: 12 });
  const first = snapshot(0);
  const near = snapshot(6);
  const far = snapshot(12);
  assert.ok(first.channels['/ch/crown-low/value'] > near.channels['/ch/crown-low/value']);
  assert.ok(object(near, 'fremont-echo').emisb > object(first, 'fremont-echo').emisb);
  assert.ok(object(far, 'california-echo').emisb > object(near, 'california-echo').emisb);
  for (const frame of [0, 1, 6, 12, 52, frameCount - 1]) {
    const sample = snapshot(frame);
    const before = offset => snapshot((frame - offset + frameCount) % frameCount).channels['/ch/crown-low/value'];
    approximately(object(sample, 'salesforce-echo-near').tx, before(6));
    approximately(object(sample, 'salesforce-echo-far').tx, before(12));
    approximately(object(sample, 'fremont-echo').emisb, 0.05 + 1.12 * before(6));
    approximately(object(sample, 'california-echo').emisb, 0.055 + 0.87 * before(12));
  }
});
