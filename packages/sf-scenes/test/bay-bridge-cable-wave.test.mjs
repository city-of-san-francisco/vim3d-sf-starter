import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { buildScene, sceneEntries } from '../src/scene.mjs';

function resultValue(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

function assertRgb(actual, expected, label) {
  for (const [i, value] of expected.entries()) {
    assert.ok(Math.abs(actual[i] - value) < 1e-9, `${label}: expected ${value}, got ${actual[i]}`);
  }
}

test('one channel sends the emissive crest eastward across the western crossing', async () => {
  const name = 'bay-bridge-cable-wave';
  const entry = (await sceneEntries()).get(name);
  const text = await buildScene(name, entry, { offline: true });
  const scene = resultValue(compileScene({ path: `${name}.vim3d`, text }));
  const sample = frame => resultValue(evaluateFrame(scene, frame, { deterministic: true })).objects
    .filter(({ path }) => path.startsWith('/obj/Hanger-Light-'))
    .sort((a, b) => a.parameters.tx - b.parameters.tx);

  for (const [frame, index] of [[140, 70], [0, 0], [70, 35]]) {
    const lights = sample(frame);
    assert.equal(lights.length, 71);
    const emissions = lights.map(({ material }) => material.emission);
    const blue = emissions.map(rgb => rgb[2]);
    assert.equal(blue.indexOf(Math.max(...blue)), index);
    assert.equal(lights[index].parameters.tx, -1401 + index * 40);
    assertRgb(emissions[index], [3.605, 6.018, 8.04], `frame ${frame}`);
    assert.ok(blue[index === 35 ? 0 : 35] < 0.2, `frame ${frame}: distant hanger should be dim`);
  }
  const start = sample(0);
  for (const [i, { material }] of sample(192).entries()) {
    assertRgb(material.emission, start[i].material.emission.slice(0, 3), `one period later, hanger ${i}`);
  }
});
