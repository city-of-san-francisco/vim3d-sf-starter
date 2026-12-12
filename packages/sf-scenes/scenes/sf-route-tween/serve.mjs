import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const load = file => readFile(new URL(file, import.meta.url));
const [{ outputFiles: [bundle] }, page, sheet, scene] = await Promise.all([
  build({ entryPoints: [fileURLToPath(new URL('./viewer.mjs', import.meta.url))], bundle: true, format: 'esm', write: false }),
  load('./index.html'),
  load('./viewer.css'),
  load('./sf-route-tween.vim3d'),
]);
const assets = new Map([
  ['/', ['text/html; charset=utf-8', page]],
  ['/viewer.css', ['text/css; charset=utf-8', sheet]],
  ['/viewer.js', ['text/javascript; charset=utf-8', bundle.contents]],
  ['/sf-route-tween.vim3d', ['text/plain; charset=utf-8', scene]],
]);
const port = Number(process.env.PORT ?? 0);
const server = createServer((request, response) => {
  const asset = assets.get(request.url.split('?', 1)[0]);
  if (!asset) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': asset[0] }).end(asset[1]);
});
server.listen(port, '127.0.0.1', () => console.log(`SF Route Lab: http://127.0.0.1:${server.address().port}/`));
