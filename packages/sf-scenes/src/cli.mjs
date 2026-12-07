import { cp, mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { file } from './files.mjs';
import { buildScene, checkScene, sceneEntries } from './scene.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { offline: { type: 'boolean' }, flat: { type: 'boolean' }, terraform: { type: 'boolean' },
    check: { type: 'boolean' }, list: { type: 'boolean' } },
});
const entries = await sceneEntries();
if (values.list) {
  console.log([...entries.keys()].join('\n'));
} else {
  const selected = positionals.length ? positionals : [...entries.keys()];
  if (!values.offline && !positionals.length) {
    throw new Error('Choose a scene with pnpm scene --list; use --offline to build all scenes.');
  }
  for (const name of selected) {
    const text = await buildScene(name, entries.get(name), values);
    checkScene(name, text);
    if (!values.check) {
      await mkdir(file('dist/'), { recursive: true });
      await cp(file('materials/'), file('dist/materials/'), { recursive: true });
      await writeFile(file(`dist/${name}.vim3d`), text);
    }
    console.log(`${name}: ${values.check ? 'checked' : 'built'}${values.offline ? ' (offline)' : ''}`);
  }
}
