import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { file } from './files.mjs';
import { ps2Sunset } from './ps2-style.mjs';
import { withoutLiveTiles } from './scene-tiles.mjs';

const args = process.argv.slice(2);
const options = Object.fromEntries(['fps', 'frame-count', 'frame', 'frames', 't', 'out', 'camera', 'browser',
  'ao-radius', 'ao-strength', 'ao-samples', 'ao-resolution-scale', 'shadow-map-size',
  'preset', 'cut', 'view', 'size', 'dpr']
  .map(name => [name, { type: 'string' }]));
const { tokens, values } = parseArgs({
  args, allowPositionals: true, strict: false, tokens: true,
  options: { ...options, ps2: { type: 'boolean' }, drawing: { type: 'boolean' }, modelled: { type: 'boolean' } },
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
    background: compiled.view?.backgroundColor, ...ps2Sunset.capture,
  }, () => evaluateFrame(compiled, Number(frame), { deterministic: true }), directory, out, browser, 4);
  if (diagnostics) throw new Error(diagnostics.map(({ message }) => message).join('\n'));
}

async function renderDrawing() {
  const { values: { out, browser, preset, cut, view = 'all', modelled, size = '1280x720', dpr = '2' } } = parseArgs({
    args, allowPositionals: true, options: {
      drawing: { type: 'boolean' }, modelled: { type: 'boolean' },
      ...Object.fromEntries(['out', 'browser', 'preset', 'cut', 'view', 'size', 'dpr'].map(key => [key, options[key]])),
    },
  });
  if (!scene || !out) {
    throw new Error('Usage: pnpm render <scene.vim3d> --drawing --out <directory> [--preset architectural|blueprint|ink] [--view ID[,ID]|all] [--cut METRES|off] [--modelled] [--size WxH] [--dpr N] [--browser PATH]');
  }
  const [width, height] = size.split('x').map(Number);
  if (!(width > 0 && height > 0)) throw new Error('Expected --size as WIDTHxHEIGHT');
  const scale = Number(dpr);
  if (!Number.isFinite(scale) || scale <= 0 || scale > 4) throw new Error('Expected --dpr between 0 and 4');

  const viewerArgs = [
    fileURLToPath(file('src/view.mjs')), resolve(scene.value),
    '--drawing', '--shots', resolve(out), '--port', '0', '--no-open',
    ...(preset ? ['--preset', preset] : []),
    ...(cut !== undefined ? ['--cut', cut] : []),
    ...(modelled ? ['--modelled'] : []),
  ];
  const viewer = spawn(process.execPath, viewerArgs, { stdio: ['ignore', 'pipe', 'inherit'] });
  const url = await new Promise((resolveUrl, rejectUrl) => {
    viewer.once('exit', code => rejectUrl(new Error(`Drawing viewer exited before starting (code ${code})`)));
    createInterface({ input: viewer.stdout }).on('line', line => {
      const match = line.match(/at (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) resolveUrl(match[1]);
      else console.log(line);
    });
  });

  const chromeBin = browser ?? process.env.VIM3D_BROWSER
    ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  const profile = await mkdtemp(join(tmpdir(), 'sf-drawing-render-'));
  const chromeArgs = [
    '--headless=new', '--no-first-run', '--hide-scrollbars',
    ...(process.platform === 'darwin'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    `--window-size=${width},${height + 120}`,
    '--force-device-scale-factor=1',
    `--user-data-dir=${profile}`,
    `${url}?shots=${encodeURIComponent(view)}&size=${width}x${height}#shot=1&dpr=${scale}`,
  ];
  let chrome;
  let chromeEnded = false;
  try {
    chrome = spawn(chromeBin, chromeArgs, { stdio: 'ignore' });
    const viewerDone = new Promise(resolveViewer => {
      viewer.once('exit', (code, signal) => resolveViewer({ source: 'viewer', code: code ?? (signal ? 1 : 0) }));
    });
    const chromeDone = new Promise(resolveChrome => {
      chrome.once('error', error => {
        chromeEnded = true;
        console.error(`Could not start Chrome (set --browser): ${error.message}`);
        resolveChrome({ source: 'chrome', code: 1 });
      });
      chrome.once('exit', (code, signal) => {
        chromeEnded = true;
        resolveChrome({ source: 'chrome', code: code ?? (signal ? 1 : 0) });
      });
    });
    const first = await Promise.race([viewerDone, chromeDone]);
    if (first.source === 'chrome') {
      viewer.kill();
      await Promise.race([viewerDone, new Promise(r => setTimeout(r, 1000))]);
      process.exitCode = first.code || 1;
    } else if (first.code) {
      process.exitCode = first.code;
    }
  } finally {
    if (viewer.exitCode === null && viewer.signalCode === null) viewer.kill();
    if (chrome && !chromeEnded && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill();
      await Promise.race([
        new Promise(resolveExit => chrome.once('exit', resolveExit)),
        new Promise(resolveTimeout => setTimeout(resolveTimeout, 3000)),
      ]);
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

let temporary;
try {
  if (values.ps2 && values.drawing) {
    throw new Error('Choose either --ps2 or --drawing');
  }
  if (values.drawing) {
    await renderDrawing();
  } else if (values.ps2) {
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
