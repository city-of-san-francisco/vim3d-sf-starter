import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';

test('Golden Gate pixel art generates aligned ID and lit scene passes', async t => {
  const output = await mkdtemp(join(tmpdir(), 'golden-gate-pixel-art-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  const source = new URL('../scenes/golden-gate-bridge-pixel-art/', import.meta.url);
  const generated = spawnSync('python3', ['-B', '-c',
    'import gen, sys; gen.W = sys.argv[1]; gen.build("id"); gen.build("lit")', output],
  { cwd: source, encoding: 'utf8' });
  if (generated.error?.code === 'ENOENT') return t.skip('Python is not installed');
  assert.ifError(generated.error);
  assert.equal(generated.status, 0, generated.stderr);

  const readFile = path => readFileSync(path);
  assert.deepEqual(readFile(join(output, 'gg_id_geo.c3d')), readFile(join(output, 'gg_lit_geo.c3d')));
  const cameras = ['id', 'lit'].map(pass => {
    const path = join(output, `gg_${pass}.c3d`);
    const text = readFile(path).toString();
    assert.match(text, new RegExp(`^world sun ${pass === 'lit' ? 'on' : 'off'}$`, 'm'));
    const scene = compileScene({ path, text }, { fps: 30, frameCount: 288, readFile });
    assert.equal(scene.diagnostics, undefined, JSON.stringify(scene.diagnostics));
    return [0, 287].map(index => {
      const frame = evaluateFrame(scene.value, index, { deterministic: true });
      assert.equal(frame.diagnostics, undefined);
      return frame.value.cameras.find(camera => camera.path === '/obj/Cam').camera.position;
    });
  });
  assert.deepEqual(cameras[0], cameras[1]);
  assert.ok(cameras[0][1][2] < cameras[0][0][2]);
});
