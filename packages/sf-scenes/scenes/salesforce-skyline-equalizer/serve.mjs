import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { atmosphereHdr } from '../../src/golden-hour/index.mjs';
import { skylineLandmarks } from './landmarks.mjs';

const load = name => readFile(new URL(name, import.meta.url));
const [{ outputFiles: [bundle] }, page, scene] = await Promise.all([
  build({ entryPoints: [fileURLToPath(new URL('viewer.mjs', import.meta.url))], bundle: true, format: 'esm', write: false }),
  load('index.html'),
  load('skyline.vim3d'),
]);
const assets = new Map([
  ['/', ['text/html; charset=utf-8', page]],
  ['/viewer.js', ['text/javascript; charset=utf-8', bundle.contents]],
  ['/skyline.vim3d', ['text/plain; charset=utf-8', scene]],
  ['/landmarks.inc', ['text/plain; charset=utf-8', skylineLandmarks()]],
  ['/twilight.hdr', ['image/vnd.radiance', atmosphereHdr({
    latitude: 37.789794, longitude: -122.396907, datetime: '2026-10-04T19:14:00-07:00',
  }, { cloud: 0.56, murk: 0.055, width: 1024, cameraHeightM: 131 })]],
]);
const server = createServer((request, response) => {
  const asset = assets.get(request.url.split('?', 1)[0]);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': asset[0] }).end(asset[1]);
});
server.listen(0, '127.0.0.1', () => console.log(`Skyline equalizer: http://127.0.0.1:${server.address().port}/`));
