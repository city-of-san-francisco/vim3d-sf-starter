import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@constructive-3d/core';
import { PerspectiveCamera, Vector3 } from 'three';
import { viewportFov } from '../scenes/golden-gate-fog-tide/framing.mjs';
import { assembleScene } from '../scenes/golden-gate-fog-tide/landscape.mjs';

const path = '../scenes/golden-gate-fog-tide/golden-gate-fog-tide.c3d';

function unwrap(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `Expected ${actual} to be near ${expected}`);
}

test('the Golden Gate weather clock drives the bay through scene operators and stored FBP graphs', async () => {
  const text = assembleScene(await readFile(new URL(path, import.meta.url), 'utf8'));
  const authored = unwrap(compileScene({ path, text }, { frameCount: 361 }));
  const stored = unwrap(fromStorageGraph(toStorageGraph(authored)));
  for (const scene of [authored, stored]) {
    const samples = [0, 45, 90, 135, 180, 270, 360];
    const frames = samples.map(frame => unwrap(evaluateFrame(scene, frame)));
    const objects = frames.map(({ objects }) => Object.fromEntries(objects.map(object => [object.path.slice(5), object])));

    for (const name of ['golden-gate--support-2', 'golden-gate--cables-2', 'golden-gate--hangers-2', 'marin-headlands']) {
      assert.ok(objects[0][name].proceduralGeometry, name);
    }
    assert.deepEqual(frames.map(({ channels }) => channels['/ch/weather-clock/value']), samples.map(frame => frame / 360));
    const opacity = objects.map(({ 'fog-centre': fog }) => fog.material.diffuse[3]);
    const drift = objects.map(({ 'fog-centre': fog }) => fog.worldMatrix[14]);
    assert.equal(opacity[0], 0);
    assert.ok(opacity[3] > 0 && opacity[3] < opacity.at(-1));
    assert.ok(drift.every((z, i) => i === 0 || z > drift[i - 1]));

    const beacon = index => ['north-beacon', 'south-beacon'].map(name => objects[index][name].material.emission[0]);
    assert.ok(beacon(0)[0] > beacon(0)[1]);
    assert.ok(beacon(1)[1] > beacon(1)[0]);
    assert.ok(beacon(samples.length - 1)[0] > beacon(0)[0]);

    const heights = objects.map(({ sailboat }) => sailboat.worldMatrix[13]);
    assert.ok(Math.max(...heights) - Math.min(...heights) > 0.9);
    assert.notDeepEqual(objects[0].hull.worldMatrix, objects[3].hull.worldMatrix);

    for (const { sailboat, 'camera-target': target, Headlands } of objects) {
      near(target.worldMatrix[12], sailboat.worldMatrix[12] * 0.65 - 11);
      near(target.worldMatrix[13], sailboat.worldMatrix[13] + 12);
      const { position, direction } = Headlands.camera;
      const delta = position.map((value, i) => target.worldMatrix[12 + i] - value);
      direction.forEach((axis, i) => near(axis, delta[i] / Math.hypot(...delta)));
    }
    assert.notDeepEqual(objects[0].Headlands.camera.direction, objects.at(-1).Headlands.camera.direction);
  }
});

test('both beacon pulses stay inside the view at 4:3 and portrait aspect ratios', async () => {
  const text = assembleScene(await readFile(new URL(path, import.meta.url), 'utf8'));
  const scene = unwrap(compileScene({ path, text }, { frameCount: 361 }));
  for (const frame of [0, 315, 360]) {
    const snapshot = unwrap(evaluateFrame(scene, frame));
    const { camera } = snapshot.cameras.find(({ path }) => path === scene.view.camera);
    for (const aspect of [4 / 3, 9 / 16]) {
      const projected = new PerspectiveCamera(viewportFov(camera.fovy, aspect), aspect, camera.znear, camera.zfar);
      projected.position.fromArray(camera.position);
      projected.up.fromArray(camera.up);
      projected.lookAt(new Vector3().fromArray(camera.direction).add(projected.position));
      projected.updateMatrixWorld();
      for (const beacon of snapshot.objects.filter(({ path }) => path.endsWith('-beacon'))) {
        const point = new Vector3().fromArray(beacon.worldMatrix, 12).project(projected);
        assert.ok(Math.abs(point.x) < 0.92 && Math.abs(point.y) < 0.92, `${beacon.path} at frame ${frame}, aspect ${aspect}`);
      }
    }
  }
});
