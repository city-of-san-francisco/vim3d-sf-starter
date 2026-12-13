import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { clearNeonFrames } from '../src/files.mjs';

test('starting a new neon capture clears the old frame sequence only', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'neon-capture-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await Promise.all([
    ...['frame-0000.png', 'frame-0240.png', 'frame-preview.png', 'hero.png', 'clip.mp4']
      .map(name => writeFile(join(directory, name), '')),
    mkdir(join(directory, 'frame-0001.png')),
  ]);
  await clearNeonFrames(directory);
  await writeFile(join(directory, 'frame-0000.png'), '');
  assert.deepEqual((await readdir(directory)).sort(),
    ['clip.mp4', 'frame-0000.png', 'frame-0001.png', 'frame-preview.png', 'hero.png']);
});
