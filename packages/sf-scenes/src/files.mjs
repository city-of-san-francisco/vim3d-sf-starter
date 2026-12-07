import { readdir, readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export const file = path => new URL(path, root);
export const readJson = async url => JSON.parse(await readFile(url, 'utf8'));
export const vim3dPath = (path, separator = sep) => path.split(separator).join('/');

export async function districts(args, { includeLive = false } = {}) {
  const names = args.length ? args : (await readdir(file('districts/')))
    .filter(name => name.endsWith('.json') && !name.endsWith('.fbp.json')).sort().map(name => name.slice(0, -5));
  const configs = await Promise.all(names.map(async name => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error(`Invalid district ID: ${name}`);
    const config = await readJson(file(`districts/${name}.json`));
    const [west, south, east, north] = config.bbox;
    const [lon, lat] = config.origin;
    if (!(west < east && south < north && west <= lon && lon <= east && south <= lat && lat <= north)
      || !(Number.isFinite(config.heightScale) && config.heightScale > 0)) {
      throw new Error(`Invalid bounds, origin or height scale for ${name}`);
    }
    return { name, config };
  }));
  return configs.filter(({ config }) => args.length || includeLive || !config.liveScenes);
}

export async function liveDistrictForScene(scene) {
  const path = resolve(scene);
  return (await districts([], { includeLive: true }))
    .find(({ config }) => config.liveScenes?.some(scene => path === fileURLToPath(file(scene))));
}
