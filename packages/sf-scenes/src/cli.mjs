import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { file, sceneFilename } from './files.mjs';
import { buildScene, checkScene, sceneEntries } from './scene.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { offline: { type: 'boolean' }, flat: { type: 'boolean' }, terraform: { type: 'boolean' },
    'bake-live': { type: 'boolean' }, check: { type: 'boolean' }, list: { type: 'boolean' },
    style: { type: 'string' }, seed: { type: 'string' } },
});
if (values.style !== undefined && values.style !== 'ps2') throw new Error('Expected --style ps2');
const entries = await sceneEntries();
if (values.list) {
  console.log([...entries.keys()].join('\n'));
} else {
  const selected = positionals.length ? positionals : [...entries.keys()];
  if (!values.offline && !positionals.length) {
    throw new Error('Choose a scene with pnpm scene --list; use --offline to build all scenes.');
  }
  for (const name of selected) {
    const assets = new Map();
    const text = await buildScene(name, entries.get(name), { ...values, assets });
    checkScene(name, text);
    if (!values.check) {
      await mkdir(file('dist/'), { recursive: true });
      await cp(file('materials/'), file('dist/materials/'), { recursive: true });
      await writeFile(file(`dist/${sceneFilename(name, values.style)}`), text);
      for (const [path, bytes] of assets) {
        const target = file(`dist/${path}`);
        await mkdir(dirname(target.pathname), { recursive: true });
        await writeFile(target, bytes);
      }
    }
    console.log(`${name}: ${values.check ? 'checked' : 'built'}${values.offline ? ' (offline)' : ''}`);
  }
  if (!values.check) await build({
    entryPoints: [fileURLToPath(file('src/tile-builders.mjs'))],
    outfile: fileURLToPath(file('dist/tile-builders.mjs')),
    bundle: true, format: 'esm', external: ['node:*'],
  });
}
