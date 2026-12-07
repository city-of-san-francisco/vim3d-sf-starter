import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { withoutLiveTiles } from './scene-tiles.mjs';

const [scene, ...options] = process.argv.slice(2);
const cli = createRequire(import.meta.url).resolve('@vim3d/cli/cli.js');
let input = scene;
let temporary;
try {
  if (scene && !scene.startsWith('-')) {
    const text = await readFile(scene, 'utf8');
    const staticText = withoutLiveTiles(text);
    if (staticText !== text) {
      input = join(dirname(scene), `.render-${randomUUID()}.vim3d`);
      await writeFile(input, staticText, { flag: 'wx' });
      temporary = input;
    }
  }
  const { status, error } = spawnSync(process.execPath, [cli, 'render', ...(input ? [input, ...options] : [])],
    { stdio: 'inherit' });
  if (error) throw error;
  process.exitCode = status ?? 1;
} finally {
  if (temporary) await rm(temporary);
}
