import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';
import materials from '../materials/catalog.json' with { type: 'json' };
import frontierTower from '../districts/frontier-tower.json' with { type: 'json' };
import { cityDriveName, defaultDriveRadius, maxDriveRadius } from './city-drive-config.mjs';
import { DRAWING_PRESET_NAMES } from './drawing/style.mjs';
import { exploreScenes } from './explore/scenes.mjs';
import { prepareSeismicView } from './seismic/view.mjs';
import { parseClock } from './time-of-day.mjs';
import { clearNeonFrames, file } from './files.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string', default: '0' }, 'no-open': { type: 'boolean' }, game: { type: 'boolean' }, explore: { type: 'boolean' },
  drawing: { type: 'boolean' }, preset: { type: 'string' }, cut: { type: 'string' }, view: { type: 'string' }, modelled: { type: 'boolean' },
  radius: { type: 'string' }, flat: { type: 'boolean' },
  traffic: { type: 'string' }, 'no-streetlights': { type: 'boolean' }, seed: { type: 'string' },
  time: { type: 'string' }, shots: { type: 'string' }, place: { type: 'string' }, fog: { type: 'boolean' }, neon: { type: 'boolean' },
} });
const [scene] = positionals;
if (positionals.length !== 1) {
  throw new Error('Usage: pnpm run view dist/NAME.c3d [--game [--radius METRES] [--flat] [--traffic COUNT] [--no-streetlights] [--seed SEED] [--fog]] [--explore [--place ID] | --drawing [--preset NAME] [--cut METRES|off] [--view ID] [--modelled] | --neon] [--shots DIR] [--time HH:MM] [--port PORT] [--no-open]');
}
if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) throw new Error('Invalid viewer port');
const name = basename(scene, '.c3d').replace(/\.ps2$/, '');
const city = name === cityDriveName;
if (city && !values.game) throw new Error(`${cityDriveName} requires --game to stream city geometry`);
if ((!city || !values.game) && (values.radius !== undefined || values.flat
  || values.traffic !== undefined || values['no-streetlights'] || values.seed !== undefined)) {
  throw new Error(`--radius, --flat, --traffic, --no-streetlights and --seed require ${cityDriveName} --game`);
}
if (values.fog && (!city || !values.game)) throw new Error(`--fog requires ${cityDriveName} --game`);
if (values.fog && values.flat) throw new Error('--fog draws the real terrain; leave off --flat');
if (values.fog && values['no-streetlights']) throw new Error('--fog lights the streets with its own lamps; leave off --no-streetlights');
if (values.time !== undefined && !values.game) throw new Error('--time requires --game');
if (values.time !== undefined && parseClock(values.time) === undefined) throw new Error('Expected --time as HH:MM (24-hour)');
const traffic = Number(values.traffic ?? 24);
if (!/^\d+$/.test(values.traffic ?? '24') || traffic > 60) throw new Error('Expected --traffic count between 0 and 60');
const seed = Number(values.seed ?? 2026);
if (!/^\d+$/.test(values.seed ?? '2026') || seed > 0xffffffff) throw new Error('Expected --seed between 0 and 4294967295');
const radius = Number(values.radius ?? defaultDriveRadius);
if (!Number.isFinite(radius) || radius < 150 || radius > maxDriveRadius) {
  throw new Error(`Expected --radius between 150 and ${maxDriveRadius} metres`);
}

if ([values.game, values.explore, values.drawing].filter(Boolean).length > 1) {
  throw new Error('Choose only one of --game, --explore, or --drawing');
}
if (!values.drawing && (values.preset !== undefined || values.cut !== undefined || values.view !== undefined || values.modelled)) {
  throw new Error('--preset, --cut, --view and --modelled require --drawing');
}
if (values.preset !== undefined && !DRAWING_PRESET_NAMES.includes(values.preset)) {
  throw new Error(`Unknown drawing preset "${values.preset}". Expected one of: ${DRAWING_PRESET_NAMES.join(', ')}`);
}
let drawingCut;
if (values.cut !== undefined) {
  if (values.cut === 'off' || values.cut === 'none') {
    drawingCut = null;
  } else {
    const parsed = Number(values.cut);
    if (!Number.isFinite(parsed)) throw new Error('Expected --cut as a number in metres or "off"');
    drawingCut = parsed;
  }
}
const neonCamera = name === 'frontier-tower' ? frontierTower.cameras.district
  : name.startsWith('frontier-tower-') ? frontierTower.cameras[`scene-${name.slice('frontier-tower-'.length)}`] : undefined;
if (values.neon && (values.game || values.explore || values.drawing || !neonCamera)) {
  throw new Error('--neon requires a baked Frontier Tower scene without --game, --explore or --drawing');
}
if (values.shots !== undefined && !values.explore && !values.neon && !values.drawing) {
  throw new Error('--shots requires --explore, --drawing or --neon');
}
if (values.place !== undefined && !values.explore) throw new Error('--place requires --explore');
if (values.place !== undefined && !exploreScenes.some(({ id }) => id === values.place)) {
  throw new Error(`Unknown explore place: ${values.place}`);
}
const gameAssets = new Map();
if (/^sf-permits-housing(?:$|-)/.test(name) && !values.game && !values.explore && !values.drawing) {
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(file('src/permits/viewer.mjs'))], bundle: true, format: 'esm', write: false,
  });
  gameAssets.set('/', ['text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>San Francisco Housing Atlas</title>
    <body style="margin:0;overflow:hidden"><canvas style="display:block;width:100vw;height:100vh"></canvas>
    <script type="module">
      import { start } from '/housing-atlas.js';
      start(document.querySelector('canvas')).catch(error => { document.body.textContent = error.message; });
    </script>`]);
  gameAssets.set('/housing-atlas.js', ['text/javascript; charset=utf-8', bundle.contents]);
}
if (values.neon) {
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(file('src/frontier-neon-preview.mjs'))], bundle: true, format: 'esm', write: false,
  });
  const capture = values.shots !== undefined;
  const seconds = neonCamera.travel.seconds;
  gameAssets.set('/', ['text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>Frontier Tower — City of Awe</title>
    <body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#070b16;color:white">
    <canvas data-seconds="${seconds}" data-capture="${capture}" style="display:block;max-width:100vw;max-height:100vh"></canvas>
    <script type="module" src="/frontier-neon.js"></script>`]);
  gameAssets.set('/frontier-neon.js', ['text/javascript; charset=utf-8', bundle.contents]);
}
if (values.drawing) {
  const drawing = await context({
    entryPoints: [fileURLToPath(file('src/drawing/viewer.mjs'))], bundle: true, format: 'esm', external: ['node:*'], write: false,
  });
  await drawing.rebuild();
  const drawingConfig = JSON.stringify({
    sceneName: name,
    ...(values.preset && { preset: values.preset }),
    ...(drawingCut !== undefined && { cut: drawingCut }),
    ...(values.view && { view: values.view }),
    ...(values.modelled && { paper: false }),
  });
  gameAssets.set('/', ['text/html; charset=utf-8', () => readFile(file('src/drawing/drawing.html'))]);
  gameAssets.set('/drawing.js', ['text/javascript; charset=utf-8', async () => (await drawing.rebuild()).outputFiles[0].contents]);
  gameAssets.set('/drawing.json', ['application/json; charset=utf-8', drawingConfig]);
}
if (values.explore) {
  // Built again on every load, so a reload shows the latest code.
  const explore = await context({
    entryPoints: [fileURLToPath(file('src/explore/explore.mjs'))], bundle: true, format: 'esm', write: false,
  });
  await explore.rebuild();
  gameAssets.set('/', ['text/html; charset=utf-8', () => readFile(file('src/explore/explore.html'))]);
  gameAssets.set('/explore.js', ['text/javascript; charset=utf-8', async () => (await explore.rebuild()).outputFiles[0].contents]);
}
if (values.game) {
  const { driveSetup } = await import('./game-rig.mjs');
  const setup = driveSetup(name);
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(file('src/game.mjs'))], bundle: true, format: 'esm', jsx: 'automatic', write: false,
  });
  gameAssets.set('/', ['text/html; charset=utf-8', await readFile(file('src/game.html'))]);
  gameAssets.set('/game.js', ['text/javascript; charset=utf-8', bundle.contents]);
  gameAssets.set('/game.json', ['application/json; charset=utf-8',
    JSON.stringify({ ...setup, ...(values.fog && { renderer: 'fog' }), ...(values.time && { timeOfDay: { time: values.time } }), ...(city && { streaming: {
      radius, flat: Boolean(values.flat), traffic, streetlights: !values['no-streetlights'], seed,
    } }) })]);
}
const assets = new Map(Object.values(materials).map(({ baseColorTexture }) =>
  [`/materials/${baseColorTexture}`, file(`materials/${baseColorTexture}`)]));
const cli = createRequire(import.meta.url).resolve('constructive-3d/cli.js');
const seismic = await prepareSeismicView(scene);
if (seismic) process.once('exit', seismic.cleanup);
const viewer = spawn(process.execPath, [
  cli, 'view', seismic?.path ?? scene, ...(!seismic ? ['--builders', fileURLToPath(file('dist/tile-builders.mjs'))] : []),
  '--host', '127.0.0.1', '--port', '0', '--no-open',
], { stdio: ['ignore', 'pipe', 'inherit'] });

// The Constructive3D viewer underneath stops with this one, however this one stops.
process.once('exit', () => viewer.kill());
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0));

const lines = createInterface({ input: viewer.stdout });
let upstreamPort;
for await (const line of lines) {
  const bound = line.match(/ at http:\/\/127\.0\.0\.1:(\d+)\/$/);
  if (bound) {
    upstreamPort = Number(bound[1]);
    break;
  }
  console.error(line);
}
if (!upstreamPort) throw new Error('Constructive3D viewer did not start');

const server = createServer(async (incoming, outgoing) => {
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(incoming.headers.host ?? '')) {
    outgoing.writeHead(403).end();
    return;
  }
  // With --shots the capture page posts each PNG and then stops the viewer.
  if (values.shots !== undefined && incoming.method === 'POST' && incoming.url.startsWith('/shot/')) {
    const shot = incoming.url.slice('/shot/'.length);
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    if (shot === 'done') {
      outgoing.writeHead(204).end();
      console.log('Shots done');
      setTimeout(() => process.exit(0), 100);
      return;
    }
    if (!/^[a-z0-9-]+\.png$/.test(shot)) {
      outgoing.writeHead(400).end();
      return;
    }
    await mkdir(values.shots, { recursive: true });
    if (values.neon && shot === 'frame-0000.png') await clearNeonFrames(values.shots);
    await writeFile(join(values.shots, shot), Buffer.concat(chunks));
    console.log(`Shot ${join(values.shots, shot)}`);
    outgoing.writeHead(204).end();
    return;
  }
  if (!['GET', 'HEAD'].includes(incoming.method)) {
    outgoing.writeHead(405).end();
    return;
  }
  const path = incoming.url.split('?')[0];
  const gameAsset = gameAssets.get(path);
  if (gameAsset) {
    const [type, body] = gameAsset;
    try {
      outgoing.writeHead(200, { 'content-type': type }).end(typeof body === 'function' ? await body() : body);
    } catch (error) {
      outgoing.writeHead(500, { 'content-type': 'text/plain' }).end(String(error.message ?? error));
    }
    return;
  }
  const asset = assets.get(path);
  if (asset) {
    try {
      outgoing.writeHead(200, { 'content-type': 'image/jpeg' }).end(await readFile(asset));
    } catch {
      outgoing.destroy();
    }
    return;
  }
  const upstream = request({ hostname: '127.0.0.1', port: upstreamPort, path: incoming.url,
    method: incoming.method }, response => {
    outgoing.writeHead(response.statusCode, response.headers);
    response.pipe(outgoing);
  });
  outgoing.on('close', () => upstream.destroy());
  upstream.on('error', () => outgoing.destroy());
  upstream.end();
});
try {
  server.listen(Number(values.port), '127.0.0.1');
  await once(server, 'listening');
} catch (error) {
  viewer.kill();
  throw error;
}
const hash = values.place ? `#scene=${values.place}` : '';
const url = `http://127.0.0.1:${server.address().port}/${hash}`;
console.log(`Viewing ${scene} at ${url}`);
if (!values['no-open']) {
  const [command, ...args] = process.platform === 'darwin' ? ['open', url]
    : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
  const browser = spawn(command, args, { stdio: 'ignore', detached: true });
  browser.on('error', () => console.error(`Open ${url} in a browser`));
  browser.unref();
}
viewer.once('exit', code => {
  server.close();
  server.closeAllConnections();
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => viewer.kill(signal));
