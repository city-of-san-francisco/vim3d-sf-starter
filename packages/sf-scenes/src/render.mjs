import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { withoutLiveTiles } from './scene-tiles.mjs';

const args = process.argv.slice(2);
const { tokens } = parseArgs({ args, allowPositionals: true, strict: false, tokens: true, options:
  Object.fromEntries(['fps', 'frame-count', 'frame', 'frames', 't', 'out', 'camera', 'browser',
    'ao-radius', 'ao-strength', 'ao-samples', 'ao-resolution-scale', 'shadow-map-size']
    .map(name => [name, { type: 'string' }])),
});
const positionals = tokens.filter(({ kind }) => kind === 'positional');
const scene = positionals.length === 1 ? positionals[0] : undefined;
const cli = createRequire(import.meta.url).resolve('@vim3d/cli/cli.js');
let temporary;
try {
  if (scene?.value.endsWith('.vim3d')) {
    const text = await readFile(scene.value, 'utf8');
    const staticText = withoutLiveTiles(text);
    if (staticText !== text) {
      const input = join(dirname(scene.value), `.render-${randomUUID()}.vim3d`);
      await writeFile(input, staticText, { flag: 'wx' });
      temporary = input;
      args[scene.index] = input;
    }
  }
  const { status, error } = spawnSync(process.execPath, [cli, 'render', ...args], { stdio: 'inherit' });
  if (error) throw error;
  process.exitCode = status ?? 1;
} finally {
  if (temporary) await rm(temporary);
}
