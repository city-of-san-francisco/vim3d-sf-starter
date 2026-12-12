import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { assembleScene } from './landscape.mjs';

const text = assembleScene(await readFile(new URL('./golden-gate-fog-tide.vim3d', import.meta.url), 'utf8'));
if (process.argv[2] === '--scene') process.stdout.write(text);
else await serve();

async function serve() {
  const [{ outputFiles: [bundle] }, html] = await Promise.all([
    build({
      entryPoints: [fileURLToPath(new URL('./demo.mjs', import.meta.url))],
      bundle: true,
      write: false,
      format: 'esm',
      define: { GOLDEN_GATE_SCENE: JSON.stringify(text) },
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
}
