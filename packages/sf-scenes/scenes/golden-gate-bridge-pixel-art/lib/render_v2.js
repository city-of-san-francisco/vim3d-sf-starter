// Vim3D 2.0 renderer driver: same path as `vim3d-cli render --frames`, plus a --size option
// (the stock CLI fixes 960x540). Uses @vim3d/core + @vim3d/cli's headless-Chrome Three.js renderer.
// usage: node render_v2.js SCENE --frames A-B[:step] --out DIR [--camera NAME] [--size 960x720] [--frame-count N]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';

const require = createRequire(import.meta.url);
const cli = process.env.VIM3D2_CLI;
const renderer = cli ? resolve(cli, 'dist/render.js') : require.resolve('@vim3d/cli/render.js');
const req = createRequire(renderer);
const { compileScene, evaluateFrame } = req('@vim3d/core');
const { renderPngs } = require(renderer);
const a = process.argv.slice(2); const path = resolve(a[0]);
const opt = k => { const i = a.indexOf('--' + k); return i < 0 ? undefined : a[i + 1]; };
const [range, stepS] = (opt('frames') || '0-0').split(':'); const [start, end] = range.split('-').map(Number);
const step = Number(stepS || 1); const size = (opt('size') || '960x720').split('x').map(Number);
const frameCount = Number(opt('frame-count') || 210); const base = dirname(path);
const readFile = f => { try { return readFileSync(resolve(base, f)); } catch (e) { return null; } };
const scene = compileScene({ path, text: readFileSync(path, 'utf8') }, { fps: 30, frameCount, readFile });
if ('diagnostics' in scene) { console.error(JSON.stringify(scene.diagnostics, null, 1)); process.exit(1); }
const name = opt('camera') || scene.value.view?.camera || 'Cam0';
const camera = name.startsWith('/') ? name : '/obj/' + name;
const count = Math.floor((end - start) / step) + 1;
const frameAt = i => evaluateFrame(scene.value, start + i * step, { deterministic: true });
renderPngs({ count, camera, background: scene.value.view?.backgroundColor, size,
  ambientOcclusion: a.includes('--no-ao') ? false : (a.includes('--ao') ? true : undefined),
  shadowMapSize: opt('shadow-map-size') ? Number(opt('shadow-map-size')) : undefined },
  frameAt, base, resolve(opt('out')), (process.env.VIM3D_BROWSER || 'google-chrome'), 4).then(d => { if (d) { console.error(JSON.stringify(d, null, 1)); process.exit(1); } },
  e => { console.error(e); process.exit(1); });
