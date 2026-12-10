import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { ps2Sunset } from './ps2-style.mjs';
import { withoutLiveTiles } from './scene-tiles.mjs';

const args = process.argv.slice(2);
const options = Object.fromEntries(['fps', 'frame-count', 'frame', 'frames', 't', 'out', 'camera', 'browser',
  'ao-radius', 'ao-strength', 'ao-samples', 'ao-resolution-scale', 'shadow-map-size']
  .map(name => [name, { type: 'string' }]));
const { tokens, values } = parseArgs({
  args, allowPositionals: true, strict: false, tokens: true, options: { ...options, ps2: { type: 'boolean' } },
});
const positionals = tokens.filter(({ kind }) => kind === 'positional');
const scene = positionals.length === 1 ? positionals[0] : undefined;
const require = createRequire(import.meta.url);
const cli = require.resolve('@vim3d/cli/cli.js');

// The Vim3D capture API supports a framebuffer size that its CLI does not expose.
async function renderPs2() {
  const { values: { out, camera, browser, frame = '0' } } = parseArgs({
    args, allowPositionals: true, options: { ps2: { type: 'boolean' },
      ...Object.fromEntries(['out', 'camera', 'browser', 'frame'].map(key => [key, options[key]])) },
  });
  if (!scene || !out || !/^\d+$/.test(frame) || !Number.isSafeInteger(Number(frame))) {
    throw new Error('Usage: pnpm render <scene.vim3d> --ps2 --out <directory> [--frame <n>] [--camera <name>] [--browser <path>]');
  }
  const path = resolve(scene.value);
  const directory = dirname(path);
  const result = compileScene({
    path, text: withoutLiveTiles(await readFile(path, 'utf8')),
  }, { readFile(asset) {
    try {
      return readFileSync(resolve(directory, asset));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  } });
  if (result.diagnostics) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  const compiled = result.value;
  const name = camera ?? compiled.view?.camera ?? 'Cam0';
  const { renderPngs } = require('@vim3d/cli/render.js');
  const diagnostics = await renderPngs({
    count: 1, camera: name.startsWith('/') ? name : `/obj/${name}`,
    background: compiled.view?.backgroundColor, size: ps2Sunset.renderSize,
  }, () => evaluateFrame(compiled, Number(frame), { deterministic: true }), directory, out, browser, 4);
  if (diagnostics) throw new Error(diagnostics.map(({ message }) => message).join('\n'));
}

let temporary;
try {
  if (values.ps2) {
    await renderPs2();
  } else {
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
  }
} finally {
  if (temporary) await rm(temporary);
}
