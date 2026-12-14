import { mkdtemp, writeFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSeismicScene, seismicSceneName } from './scene.mjs';

export async function prepareSeismicView(scene, build = buildSeismicScene) {
  if (scene !== seismicSceneName) return;
  const text = await build();
  const directory = await mkdtemp(join(tmpdir(), 'vim3d-seismic-'));
  const cleanup = () => rmSync(directory, { recursive: true, force: true });
  const path = join(directory, `${seismicSceneName}.vim3d`);
  try {
    await writeFile(path, text);
    return { path, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
