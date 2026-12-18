// Karl the Fog as geometry.
//
// San Francisco's fog is a layer of cloud a couple of hundred metres deep that the wind
// pushes in off the ocean. It pours through the Golden Gate, fills the low ground of the
// western avenues, laps round Twin Peaks and reaches downtown last or not at all. That
// behaviour comes from one map: how hard it is for air from the ocean, keeping to low
// ground, to reach each point. The fog covers everything easier to reach than a front that
// comes in with the evening and goes out with the midday sun. Ported from Fly for Fog,
// where the same map drives a ray-marched volume; here it shapes the top of the layer as a
// surface, which every Constructive3D renderer can draw.
import { noiseTexture, sampleNoise } from './noise.mjs';

/** The game's grid spacing, which its costs were tuned on: reach is the same in metres on any grid. */
const STEP_M = 60.5;
/** The cost, in the game's steps at sea level, of the hardest place the fog reaches. */
const FAR = 320;
/** Ground higher than this stops the fog altogether. */
const WALL = 330;
/** How deep the layer is over the sea, in metres. */
export const KARL_TOP_M = 172;
/** How soft the front is, as a fraction of reach. */
const EDGE = 0.07;

/**
 * Where the front stands at each solar hour of a summer day, as hour and reach in turn. On this scale
 * Ocean Beach is about 0.04, the Golden Gate 0.19, the Sunset 0.28, the Marina 0.39, Alcatraz 0.45 and
 * downtown 0.61. It clears the beach from one to four in the afternoon and is back through the Gate by sunset.
 */
const DAY = [0, 0.56, 4, 0.6, 7, 0.58, 9.5, 0.46, 11.5, 0.2, 13, -0.08, 16, -0.06, 17, 0.08, 18.2, 0.36, 19, 0.46, 21, 0.51, 24, 0.56];
/** On a late evening the fog's return comes this many hours later, so the sun sets over a clear ocean. */
const LATE_HOURS = 2.6;

const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function frontAt(hour, { late = false } = {}) {
  let h = ((hour % 24) + 24) % 24;
  if (late) h -= LATE_HOURS * smoothstep(15.5, 17, h) * (1 - smoothstep(21.5, 24, h));
  for (let i = 0; i + 3 < DAY.length; i += 2) {
    if (h <= DAY[i + 2]) return DAY[i + 1] + (DAY[i + 3] - DAY[i + 1]) * smoothstep(DAY[i], DAY[i + 2], h);
  }
  return DAY[1];
}

/** Local apparent solar time, in hours, from the same solar terms Constructive3D uses for the sun. */
export function solarHour(epochMs, longitude) {
  const DEG = Math.PI / 180, sin = v => Math.sin(v * DEG), cos = v => Math.cos(v * DEG);
  const t = (epochMs / 86400000 + 2440587.5 - 2451545) / 36525;
  const l0 = (((280.46646 + t * (36000.76983 + t * 0.0003032)) % 360) + 360) % 360;
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t), e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const omega = 125.04 - 1934.136 * t;
  const obliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cos(omega);
  const y = Math.tan((obliquity / 2) * DEG) ** 2;
  const minutes = (4 / DEG) * (y * sin(2 * l0) - 2 * e * sin(m) + 4 * e * y * sin(m) * cos(2 * l0) - 0.5 * y * y * sin(4 * l0) - 1.25 * e * e * sin(2 * m));
  const day = (((epochMs % 86400000) + 86400000) % 86400000) / 60000;
  return ((((day + minutes + 4 * longitude) / 60) % 24) + 24) % 24;
}

/**
 * For every point of a terrain grid, how hard it is for air from the grid's western edge to get there, from 0 to 1.
 * Each step costs more the higher the ground it crosses, so the cheap ways in are the sea, the Golden Gate and the
 * low passes. `grid` is a Constructive3D heightfield descriptor in scene metres: columns run east (+x), rows run south (+z).
 */
export function reachMap({ columns, rows, spacing: [dx, dy], heights }) {
  const n = columns * rows, cost = new Float64Array(n).fill(Infinity), done = new Uint8Array(n);
  const ground = Float64Array.from(heights, h => Math.max(0, h));
  const heap = [], key = [];
  const push = (node, k) => {
    let c = heap.length;
    heap.push(node);
    key.push(k);
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (key[p] <= k) break;
      heap[c] = heap[p];
      key[c] = key[p];
      heap[p] = node;
      key[p] = k;
      c = p;
    }
  };
  const pop = () => {
    const node = heap[0], last = heap.pop(), lk = key.pop(), size = heap.length;
    if (size) {
      let c = 0;
      for (;;) {
        let s = c * 2 + 1;
        if (s >= size) break;
        if (s + 1 < size && key[s + 1] < key[s]) s++;
        if (key[s] >= lk) break;
        heap[c] = heap[s];
        key[c] = key[s];
        c = s;
      }
      heap[c] = last;
      key[c] = lk;
    }
    return node;
  };
  for (let j = 0; j < rows; j++) if (ground[j * columns] <= WALL) {
    cost[j * columns] = 0;
    push(j * columns, 0);
  }
  const diagonal = Math.hypot(dx, dy);
  while (heap.length) {
    const k0 = key[0], node = pop();
    if (done[node]) continue;
    done[node] = 1;
    const i = node % columns, j = (node - i) / columns;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if (!a && !b) continue;
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= columns || jj >= rows) continue;
      const m = jj * columns + ii, h = ground[m];
      if (h > WALL) continue;
      const next = k0 + ((a && b ? diagonal : a ? dx : dy) / STEP_M) * (1 + (h / 55) ** 2);
      if (next < cost[m]) {
        cost[m] = next;
        push(m, next);
      }
    }
  }
  // The search runs along the grid's eight directions, which shows as corners in the front: blur them off over
  // about two of the game's steps.
  let reach = Float64Array.from(cost, c => Math.min(1, c / FAR));
  const radius = Math.max(1, Math.round(STEP_M / Math.min(dx, dy)));
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(n);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      let sum = 0, count = 0;
      for (let b = -radius; b <= radius; b++) for (let a = -radius; a <= radius; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= columns || jj >= rows) continue;
        sum += reach[jj * columns + ii];
        count++;
      }
      next[j * columns + i] = sum / count;
    }
    reach = next;
  }
  return reach;
}

/** Two passes of a box blur `radius` cells wide, the edges kept. */
function blur(field, columns, rows, radius) {
  let out = Float64Array.from(field);
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(out.length);
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      let sum = 0, count = 0;
      for (let b = -radius; b <= radius; b++) for (let a = -radius; a <= radius; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= columns || jj >= rows) continue;
        sum += out[jj * columns + ii];
        count++;
      }
      next[j * columns + i] = sum / count;
    }
    out = next;
  }
  return out;
}

function bilinear(field, columns, rows, fx, fy) {
  const x = Math.min(columns - 1.001, Math.max(0, fx)), y = Math.min(rows - 1.001, Math.max(0, fy));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * columns + i;
  return field[k] * (1 - u) * (1 - v) + field[k + 1] * u * (1 - v) + field[k + columns] * (1 - u) * v + field[k + columns + 1] * u * v;
}

/**
 * The top of the fog layer as a mesh in scene metres. The layer is shallower at its leading edge, rides up a little
 * over high ground, and is quilted into billows; where the front thins out the surface comes down to the water, and
 * hills and towers taller than the layer stand out of it. The game draws a volume whose lid thins out over its top
 * fifth; the surface here sits where that lid looks solid. Returns no mesh where the fog covers nothing.
 */
export function karlMeshes({ grid, front, name = 'karl', cellM = 40, topM = KARL_TOP_M, edgeM = 260, glow, reach = reachMap(grid), noise = noiseTexture() }) {
  const { columns, rows, origin: [x0, z0], spacing: [dx, dz], heights } = grid;
  const width = (columns - 1) * dx, depth = (rows - 1) * dz;
  const cols = Math.max(2, Math.round(width / cellM) + 1), rws = Math.max(2, Math.round(depth / cellM) + 1);
  const n = [0, 0, 0, 0], ys = new Float64Array(cols * rws), covers = new Float64Array(cols * rws), grounds = new Float64Array(cols * rws);
  const xAt = i => x0 + (i / (cols - 1)) * width, zAt = j => z0 + (j / (rws - 1)) * depth;
  for (let j = 0; j < rws; j++) for (let i = 0; i < cols; i++) {
    const x = xAt(i), z = zAt(j), fx = (x - x0) / dx, fz = (z - z0) / dz;
    const ground = Math.max(0, bilinear(heights, columns, rows, fx, fz)), r = bilinear(reach, columns, rows, fx, fz);
    // The noise is a lattice: turned away from the compass and laid over itself at sizes that share no multiple, it shows no rows.
    const wx = 0.829 * x + 0.559 * z, wz = -0.559 * x + 0.829 * z;
    const broad = sampleNoise(noise, wx / 6100, wz / 6100, cellM / 6100, n).slice();
    const cover = 1 - smoothstep(front - EDGE, front + EDGE, r + (broad[0] - 0.5) * 0.17);
    const top = topM * (0.6 + 0.4 * cover) * (0.8 + 0.34 * broad[1]) + Math.max(0, ground - 120) * 0.3;
    // Billows a kilometre across, smaller ones on them, and domes where the cellular pattern peaks.
    const billow = sampleNoise(noise, wx / 1150, wz / 1150, cellM / 1150, n)[0] * 0.6 + sampleNoise(noise, wx / 370 + 0.37, wz / 370 + 0.37, cellM / 370, n)[0] * 0.4;
    const dome = sampleNoise(noise, wx / 1800 + 0.21, wz / 1800 + 0.6, cellM / 1800, n)[1];
    const surface = top * (0.8 + (billow - 0.5) * 0.34 + (dome - 0.45) * 0.2);
    covers[j * cols + i] = cover;
    grounds[j * cols + i] = ground;
    ys[j * cols + i] = surface;
  }
  // Over land the front can be a single cell wide, which as a surface is a cliff. Spread the cover over a few hundred
  // metres first, so the bank's edge slopes down to the ground the way the leading edge of the layer does.
  const soft = blur(covers, cols, rws, Math.max(1, Math.round(edgeM / cellM)));
  for (let k = 0; k < ys.length; k++) {
    ys[k] = grounds[k] + (ys[k] - grounds[k]) * smoothstep(0.05, 0.6, soft[k]) - 3 * (1 - smoothstep(0, 0.15, soft[k]));
    covers[k] = Math.max(covers[k], soft[k]);
  }
  const positions = [], indices = [], index = new Int32Array(cols * rws).fill(-1);
  const vertex = k => {
    if (index[k] < 0) {
      const i = k % cols, j = (k - i) / cols;
      index[k] = positions.length / 3;
      positions.push(+xAt(i).toFixed(1), +ys[k].toFixed(1), +zAt(j).toFixed(1));
    }
    return index[k];
  };
  for (let j = 0; j + 1 < rws; j++) for (let i = 0; i + 1 < cols; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    if (Math.max(covers[a], covers[b], covers[c], covers[d]) < 0.01) continue;
    // Rows run south, so this winding faces up.
    indices.push(vertex(a), vertex(c), vertex(d), vertex(a), vertex(d), vertex(b));
  }
  if (!indices.length) return [];
  return [{
    name, geometry: { primitive: 'mesh', positions, indices }, color: '#eef0f2', roughness: 1, metalness: 0,
    ...(glow && { emission: glow }), center: [x0 + width / 2, z0 + depth / 2], centerY: topM / 2,
  }];
}
