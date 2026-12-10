import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { basename } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import materials from '../materials/catalog.json' with { type: 'json' };
import { file } from './files.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  port: { type: 'string', default: '0' }, 'no-open': { type: 'boolean' }, game: { type: 'boolean' },
} });
const [scene] = positionals;
if (positionals.length !== 1) throw new Error('Usage: pnpm run view dist/NAME.vim3d [--game] [--port PORT] [--no-open]');
if (!/^\d+$/.test(values.port) || Number(values.port) > 65535) throw new Error('Invalid viewer port');

const gameAssets = new Map();
if (values.game) {
  const { driveSetup } = await import('./game-rig.mjs');
  const setup = driveSetup(basename(scene, '.vim3d'));
  const { outputFiles: [bundle] } = await build({
    entryPoints: [fileURLToPath(file('src/game.mjs'))], bundle: true, format: 'esm', write: false,
  });
  gameAssets.set('/', ['text/html; charset=utf-8', await readFile(file('src/game.html'))]);
  gameAssets.set('/game.js', ['text/javascript; charset=utf-8', bundle.contents]);
  gameAssets.set('/game.json', ['application/json; charset=utf-8', JSON.stringify(setup)]);
}
const assets = new Map(Object.values(materials).map(({ baseColorTexture }) =>
  [`/materials/${baseColorTexture}`, file(`materials/${baseColorTexture}`)]));
const cli = createRequire(import.meta.url).resolve('@vim3d/cli/cli.js');
const viewer = spawn(process.execPath, [
  cli, 'view', scene, '--builders', fileURLToPath(file('dist/tile-builders.mjs')),
  '--host', '127.0.0.1', '--port', '0', '--no-open',
], { stdio: ['ignore', 'pipe', 'inherit'] });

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
if (!upstreamPort) throw new Error('Vim3D viewer did not start');

const server = createServer(async (incoming, outgoing) => {
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(incoming.headers.host ?? '')) {
    outgoing.writeHead(403).end();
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
    outgoing.writeHead(200, { 'content-type': type }).end(body);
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
const url = `http://127.0.0.1:${server.address().port}/`;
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
