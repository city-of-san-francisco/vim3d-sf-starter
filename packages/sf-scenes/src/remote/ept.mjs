import { createLazPerf } from 'laz-perf';

// Entwine Point Tile reader: walks the octree hierarchy and decodes only the LAZ nodes that overlap a WGS84 bbox.
const R = 6378137;
const mercator = ([lon, lat]) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
const wgs84 = (x, y) => [x / R * 180 / Math.PI, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI];
let lazPerf;

async function json(fetch, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`EPT request failed: ${response.status} ${url}`);
  return response.json();
}

async function bytes(fetch, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`EPT request failed: ${response.status} ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

function decodeLaz(laz, buffer, [west, south, east, north], emit) {
  const header = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const format = header.getUint8(104) & 0x3f, length = header.getUint16(105, true);
  const scale = [131, 139, 147].map(offset => header.getFloat64(offset, true));
  const offset = [155, 163, 171].map(at => header.getFloat64(at, true));
  const file = laz._malloc(buffer.length);
  const point = laz._malloc(length);
  const reader = new laz.LASZip();
  try {
    laz.HEAPU8.set(buffer, file);
    reader.open(file, buffer.length);
    for (let i = 0, count = reader.getCount(); i < count; i++) {
      reader.getPoint(point);
      const view = new DataView(laz.HEAPU8.buffer, point, length);
      const x = view.getInt32(0, true) * scale[0] + offset[0], y = view.getInt32(4, true) * scale[1] + offset[1];
      if (x < west || x > east || y < south || y > north) continue;
      const z = view.getInt32(8, true) * scale[2] + offset[2];
      emit(x, y, z, format >= 6 ? view.getUint8(16) : view.getUint8(15) & 31);
    }
  } finally {
    reader.delete();
    laz._free(point);
    laz._free(file);
  }
}

export async function loadEpt(url, bbox, { fetch = globalThis.fetch, maxDepth = Infinity, maxPoints = 8e6 } = {}) {
  const base = url.replace(/\/ept\.json$/, '');
  const ept = await json(fetch, url);
  if (ept.dataType !== 'laszip' || ept.srs?.horizontal !== '3857') {
    throw new Error(`Unsupported EPT ${ept.dataType} in EPSG:${ept.srs?.horizontal}`);
  }
  const [x0, y0, , x1] = ept.bounds;
  const [west, south] = mercator([bbox[0], bbox[1]]), [east, north] = mercator([bbox[2], bbox[3]]);
  const overlaps = key => {
    const [depth, x, y] = key.split('-').map(Number);
    const size = (x1 - x0) / 2 ** depth, left = x0 + x * size, bottom = y0 + y * size;
    return depth <= maxDepth && left <= east && left + size >= west && bottom <= north && bottom + size >= south;
  };
  const nodes = [];
  async function walk(root) {
    const hierarchy = await json(fetch, `${base}/ept-hierarchy/${root}.json`);
    const subtrees = [];
    for (const [key, count] of Object.entries(hierarchy)) {
      if (!count || !overlaps(key)) continue;
      if (count === -1) subtrees.push(key); else if (key !== root || !nodes.includes(key)) nodes.push(key);
    }
    await Promise.all(subtrees.filter(key => key !== root).map(walk));
  }
  await walk('0-0-0-0');
  const unique = [...new Set(nodes)];
  lazPerf ??= createLazPerf();
  const laz = await lazPerf;
  const xs = [], ys = [], zs = [], classes = [];
  const buffers = await Promise.all(unique.map(key => bytes(fetch, `${base}/ept-data/${key}.laz`)));
  for (const buffer of buffers) {
    decodeLaz(laz, buffer, [west, south, east, north], (x, y, z, classification) => {
      if (xs.length >= maxPoints) throw new Error(`EPT query exceeds ${maxPoints} points`);
      xs.push(x); ys.push(y); zs.push(z); classes.push(classification);
    });
  }
  const lon = new Float64Array(xs.length), lat = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) [lon[i], lat[i]] = wgs84(xs[i], ys[i]);
  return { url, nodes: unique.length, count: xs.length, lon, lat, z: Float32Array.from(zs), classification: Uint8Array.from(classes) };
}
