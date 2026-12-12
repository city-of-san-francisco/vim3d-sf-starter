import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const [{ outputFiles: [bundle] }, html] = await Promise.all([
  build({
    entryPoints: [fileURLToPath(new URL('./demo.mjs', import.meta.url))],
    bundle: true,
    write: false,
    format: 'esm',
    loader: { '.vim3d': 'text' },
  }),
  readFile(new URL('./index.html', import.meta.url)),
]);

const responses = new Map([
  ['/', ['text/html; charset=utf-8', html]],
  ['/demo.js', ['text/javascript; charset=utf-8', bundle.contents]],
]);
const server = createServer((request, response) => {
  const route = responses.get(request.url);
  if (!route) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': route[0] }).end(route[1]);
});
server.listen(0, '127.0.0.1', () => {
  console.log(`Golden Gate · Fog & Tide: http://127.0.0.1:${server.address().port}/`);
});
