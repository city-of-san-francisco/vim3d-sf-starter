import { readdir, readFile, unlink } from 'node:fs/promises';
import { join, sep } from 'node:path';

const root = new URL('../', import.meta.url);
export const file = path => new URL(path, root);
export const sceneFilename = (name, style) => `${name}${style === 'ps2' ? '.ps2' : ''}.vim3d`;
export const readJson = async url => JSON.parse(await readFile(url, 'utf8'));
export const vim3dPath = (path, separator = sep) => path.split(separator).join('/');

export async function clearNeonFrames(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  await Promise.all(entries.filter(entry => (entry.isFile() || entry.isSymbolicLink())
    && /^frame-\d{4,}\.png$/.test(entry.name)).map(entry => unlink(join(directory, entry.name))));
}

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
