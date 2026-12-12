// Tileable noise for the sky's cloud decks and Karl's billows, computed once and looked up
// like a texture: 256 by 256, red is billowy value noise, green a soft cellular pattern,
// blue the same pattern three times finer, alpha fine grain. Ported from Fly for Fog.

const SIZE = 256;

function hash(i, j, k, seed) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(seed, 1013904223)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, p) => ((i % p) + p) % p;
const ease = t => t * t * (3 - 2 * t);

function value(x, y, p, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
  const x0 = wrap(xi, p), x1 = wrap(xi + 1, p), y0 = wrap(yi, p), y1 = wrap(yi + 1, p);
  const a = hash(x0, y0, 0, seed), b = hash(x1, y0, 0, seed), c = hash(x0, y1, 0, seed), d = hash(x1, y1, 0, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function billow(u, v, p, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += value(u * p, v * p, p, seed + o) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function cells(x, y, p, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let best = 9;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const i = xi + a, j = yi + b, wi = wrap(i, p), wj = wrap(j, p);
    const dx = i + hash(wi, wj, 0, seed) - x, dy = j + hash(wi, wj, 0, seed + 7) - y;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.max(0, 1 - Math.sqrt(best));
}

/** The noise texture with a chain of box-filtered levels, so distant lookups are smooth rather than aliased. */
export function noiseTexture() {
  const level = new Float32Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    // 8-bit steps, as the game's texture stores them, so the clouds match it.
    const u = (x + 0.5) / SIZE, v = (y + 0.5) / SIZE, o = (y * SIZE + x) * 4;
    level[o] = Math.floor(billow(u, v, 4, 6, 11) * 255) / 255;
    level[o + 1] = Math.floor(cells(u * 6, v * 6, 6, 21) * 255) / 255;
    level[o + 2] = Math.floor(cells(u * 18, v * 18, 18, 31) * 255) / 255;
    level[o + 3] = Math.floor(hash(x, y, 5, 41) * 255) / 255;
  }
  const levels = [level];
  for (let size = SIZE / 2; size >= 1; size /= 2) {
    const above = levels.at(-1), next = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 4; c++) {
      const at = (i, j) => above[(j * size * 2 + i) * 4 + c];
      next[(y * size + x) * 4 + c] = (at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) + at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4;
    }
    levels.push(next);
  }
  return levels;
}

function bilinear(level, size, u, v, out) {
  const fx = u * size - 0.5, fy = v * size - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const i0 = wrap(x0, size), i1 = wrap(x0 + 1, size), j0 = wrap(y0, size), j1 = wrap(y0 + 1, size);
  for (let c = 0; c < 4; c++) {
    const a = level[(j0 * size + i0) * 4 + c], b = level[(j0 * size + i1) * 4 + c];
    const d = level[(j1 * size + i0) * 4 + c], e = level[(j1 * size + i1) * 4 + c];
    out[c] = (a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty;
  }
  return out;
}

const lower = [0, 0, 0, 0];
/**
 * Looks the texture up at `u, v` (one unit is the whole texture, and it repeats), blurred to suit a
 * pixel that spans `footprint` units, as a GPU's mipmaps would.
 */
export function sampleNoise(levels, u, v, footprint = 0, out = [0, 0, 0, 0]) {
  const lod = Math.min(levels.length - 1, Math.max(0, Math.log2(Math.max(footprint * SIZE, 1e-9))));
  const k = Math.floor(lod), t = lod - k;
  bilinear(levels[k], SIZE >> k, u, v, out);
  if (t > 0 && k + 1 < levels.length) {
    bilinear(levels[k + 1], SIZE >> (k + 1), u, v, lower);
    for (let c = 0; c < 4; c++) out[c] += (lower[c] - out[c]) * t;
  }
  return out;
}
