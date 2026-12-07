import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 128;

// Deterministic hash noise for painterly brushwork and fabric grain
function hash2(x, y, seed = 1) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed = 1, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function createCanvas(size = SIZE) {
  return { size, data: new Float32Array(size * size * 3) };
}

function paintPixel(canvas, x, y, r, g = r, b = r) {
  const i = (y * canvas.size + x) * 3;
  canvas.data[i] = clamp(r);
  canvas.data[i + 1] = clamp(g);
  canvas.data[i + 2] = clamp(b);
}

/**
 * Period-authentic PS2 / RenderWare texture compression pass:
 * 4x4 block quantization (DXT1/CLUT-like) + subtle 5-bit color stepping + painterly grain.
 */
function applyPs2Compression(canvas, { blockStrength = 0.42, quantLevels = 28, grain = 0.018, seed = 7 } = {}) {
  const { size, data } = canvas;
  const out = new Float32Array(data.length);

  for (let by = 0; by < size; by += 4) {
    for (let bx = 0; bx < size; bx += 4) {
      let minL = 1;
      let maxL = 0;
      let minR = 1, minG = 1, minB = 1;
      let maxR = 0, maxG = 0, maxB = 0;
      for (let dy = 0; dy < 4 && by + dy < size; dy++) {
        for (let dx = 0; dx < 4 && bx + dx < size; dx++) {
          const idx = ((by + dy) * size + (bx + dx)) * 3;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          if (l < minL) { minL = l; minR = r; minG = g; minB = b; }
          if (l > maxL) { maxL = l; maxR = r; maxG = g; maxB = b; }
        }
      }
      const span = Math.max(1e-4, maxL - minL);
      for (let dy = 0; dy < 4 && by + dy < size; dy++) {
        for (let dx = 0; dx < 4 && bx + dx < size; dx++) {
          const x = bx + dx;
          const y = by + dy;
          const idx = (y * size + x) * 3;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          // 4-level DXT1 interpolation along block endpoints
          const t = Math.round(((l - minL) / span) * 3) / 3;
          const qr = minR + (maxR - minR) * t;
          const qg = minG + (maxG - minG) * t;
          const qb = minB + (maxB - minB) * t;
          const gNoise = (hash2(x, y, seed) - 0.5) * grain;
          const mr = r * (1 - blockStrength) + qr * blockStrength + gNoise;
          const mg = g * (1 - blockStrength) + qg * blockStrength + gNoise;
          const mb = b * (1 - blockStrength) + qb * blockStrength + gNoise;
          out[idx] = clamp(Math.round(mr * quantLevels) / quantLevels);
          out[idx + 1] = clamp(Math.round(mg * quantLevels) / quantLevels);
          out[idx + 2] = clamp(Math.round(mb * quantLevels) / quantLevels);
        }
      }
    }
  }
  canvas.data = out;
  return canvas;
}

/**
 * Hand-painted angular PS2 face texture (u=0.5 is front center +Z, v=0 is chin, v=1 is crown).
 * Designed to be multiplied by any skin palette color via tint=true.
 */
export function generateFaceTexture({ stubble = false, seed = 11 } = {}) {
  const c = createCanvas(SIZE);
  for (let py = 0; py < SIZE; py++) {
    // PNG row 0 is top (v=1); UV v=0 is bottom (chin)
    const v = 1 - py / (SIZE - 1);
    for (let px = 0; px < SIZE; px++) {
      const u = px / (SIZE - 1);
      const du = u - 0.5;
      const absDu = Math.abs(du);

      // Painterly skin base with warm-cool brushstroke variation
      const brush = (fbm(u * 14, v * 14, seed, 3) - 0.5) * 0.08;
      let r = 0.91 + brush;
      let g = 0.89 + brush * 0.95;
      let b = 0.87 + brush * 0.85;

      // Ambient occlusion under chin/jawline and around back of head/temples
      const jawAO = smoothstep(0.0, 0.2, v);
      const sideShade = 1 - 0.22 * smoothstep(0.18, 0.42, absDu);
      const crownShade = 1 - 0.14 * smoothstep(0.76, 0.98, v);
      const baseShade = (0.64 + 0.36 * jawAO) * sideShade * crownShade;
      r *= baseShade;
      g *= baseShade * 0.985;
      b *= baseShade * 0.97;

      // Sculpted cheekbones (warm highlight) & hollow below cheekbone
      const cheekDist = Math.hypot((absDu - 0.115) / 0.065, (v - 0.46) / 0.085);
      const cheekHi = Math.max(0, 1 - cheekDist);
      r += cheekHi * 0.075;
      g += cheekHi * 0.055;
      b += cheekHi * 0.04;

      const hollowDist = Math.hypot((absDu - 0.11) / 0.075, (v - 0.31) / 0.075);
      const hollow = Math.max(0, 1 - hollowDist);
      r *= 1 - hollow * 0.14;
      g *= 1 - hollow * 0.15;
      b *= 1 - hollow * 0.14;

      // Forehead & brow ridge highlight
      const browHi = Math.max(0, 1 - Math.hypot(du / 0.16, (v - 0.72) / 0.065));
      r += browHi * 0.06;
      g += browHi * 0.055;
      b += browHi * 0.045;

      // Nose bridge highlight + nostril shadow
      const noseBridge = Math.max(0, 1 - Math.hypot(du / 0.024, (v - 0.445) / 0.1));
      r += noseBridge * 0.09;
      g += noseBridge * 0.085;
      b += noseBridge * 0.075;
      const noseSide = Math.max(0, 1 - Math.hypot((absDu - 0.03) / 0.02, (v - 0.42) / 0.085));
      r *= 1 - noseSide * 0.2;
      g *= 1 - noseSide * 0.22;
      b *= 1 - noseSide * 0.22;
      const nostril = Math.max(0, 1 - Math.hypot((absDu - 0.019) / 0.015, (v - 0.355) / 0.015));
      r *= 1 - nostril * 0.48;
      g *= 1 - nostril * 0.5;
      b *= 1 - nostril * 0.5;

      // Deep-set eye sockets (positioned clearly below hats/beanies for unmistakable face readability)
      const eyeU = 0.082;
      const eyeV = 0.505;
      const socket = Math.max(0, 1 - Math.hypot((absDu - eyeU) / 0.058, (v - eyeV) / 0.055));
      r *= 1 - socket * 0.28;
      g *= 1 - socket * 0.3;
      b *= 1 - socket * 0.26;

      // Sclera (almond eye opening, crisp contrast at 128x128)
      const ex = (absDu - eyeU) / 0.043;
      const ey = (v - (eyeV - 0.003)) / 0.022;
      if (ex * ex + ey * ey < 1) {
        const edge = 1 - smoothstep(0.65, 1.0, Math.sqrt(ex * ex + ey * ey));
        const lidShadow = smoothstep(0.0, 0.7, -ey + 0.5);
        const w = 0.8 + 0.16 * lidShadow;
        r = r * (1 - edge) + w * edge;
        g = g * (1 - edge) + (w * 0.99) * edge;
        b = b * (1 - edge) + (w * 0.97) * edge;
      }

      // Dark iris & pupil
      const ix = (absDu - eyeU) / 0.019;
      const iy = (v - (eyeV - 0.002)) / 0.018;
      if (ix * ix + iy * iy < 1) {
        const irisMask = 1 - smoothstep(0.55, 1.0, Math.sqrt(ix * ix + iy * iy));
        r = r * (1 - irisMask) + 0.12 * irisMask;
        g = g * (1 - irisMask) + 0.1 * irisMask;
        b = b * (1 - irisMask) + 0.09 * irisMask;
      }

      // Upper eyelid lash line
      const lidX = (absDu - eyeU) / 0.046;
      const lidY = (v - (eyeV + 0.017)) / 0.01;
      if (lidX * lidX + lidY * lidY < 1) {
        const lid = 1 - Math.sqrt(lidX * lidX + lidY * lidY);
        r *= 1 - lid * 0.72;
        g *= 1 - lid * 0.74;
        b *= 1 - lid * 0.74;
      }

      // Angular confident eyebrows (level-to-slightly furrowed inner edge, clear below hatline)
      const browSlope = (absDu - eyeU) * -0.14;
      const bx = (absDu - eyeU) / 0.056;
      const by = (v - (0.578 + browSlope)) / 0.016;
      if (bx * bx + by * by < 1) {
        const brow = 1 - smoothstep(0.35, 1.0, Math.sqrt(bx * bx + by * by));
        r = r * (1 - brow) + 0.13 * brow;
        g = g * (1 - brow) + 0.11 * brow;
        b = b * (1 - brow) + 0.1 * brow;
      }

      // Realistic shadowed mouth (straight confident protagonist line, darker upper lip, subtle lower lip highlight)
      const mouthX = du / 0.072;
      const upperLipY = (v - 0.264) / 0.013;
      if (mouthX * mouthX + upperLipY * upperLipY < 1) {
        const m = 1 - smoothstep(0.3, 1.0, Math.sqrt(mouthX * mouthX + upperLipY * upperLipY));
        r *= 1 - m * 0.36;
        g *= 1 - m * 0.46;
        b *= 1 - m * 0.46;
      }
      const mouthLine = Math.max(0, 1 - Math.hypot(du / 0.072, (v - 0.252) / 0.006));
      r *= 1 - mouthLine * 0.52;
      g *= 1 - mouthLine * 0.56;
      b *= 1 - mouthLine * 0.56;
      const lowerLip = Math.max(0, 1 - Math.hypot(du / 0.048, (v - 0.236) / 0.013));
      r += lowerLip * 0.05;
      g += lowerLip * 0.025;
      b += lowerLip * 0.02;
      const chinShadow = Math.max(0, 1 - Math.hypot(du / 0.046, (v - 0.204) / 0.018));
      r *= 1 - chinShadow * 0.22;
      g *= 1 - chinShadow * 0.24;
      b *= 1 - chinShadow * 0.24;

      // Optional 5-o'clock shadow / jaw stubble
      if (stubble) {
        const beardZone = (1 - smoothstep(0.08, 0.19, absDu)) * smoothstep(0.04, 0.14, v) * (1 - smoothstep(0.28, 0.37, v));
        const stacheZone = (1 - smoothstep(0.045, 0.085, absDu)) * smoothstep(0.26, 0.29, v) * (1 - smoothstep(0.32, 0.355, v));
        const mask = clamp(beardZone * 0.74 + stacheZone * 0.68);
        if (mask > 0.01) {
          const speck = 0.65 + 0.35 * hash2(px, py, seed + 91);
          r *= 1 - mask * 0.28 * speck;
          g *= 1 - mask * 0.3 * speck;
          b *= 1 - mask * 0.29 * speck;
        }
      }

      paintPixel(c, px, py, r, g, b);
    }
  }
  return applyPs2Compression(c, { blockStrength: 0.38, quantLevels: 30, grain: 0.02, seed });
}

/**
 * Hand-painted Y2K streetwear outerwear texture: woven fabric, zipper/placket seam,
 * painted crease folds, pocket shading, and darker collar/hem AO.
 */
export function generateOuterwearTexture({ seed = 23 } = {}) {
  const c = createCanvas(SIZE);
  for (let py = 0; py < SIZE; py++) {
    const v = 1 - py / (SIZE - 1);
    for (let px = 0; px < SIZE; px++) {
      const u = px / (SIZE - 1);
      // Woven cloth cross-hatch + painterly broad brush variation
      const weave = ((px % 2 === 0 ? 1 : -1) * 0.014) + ((py % 2 === 0 ? 1 : -1) * 0.012);
      const cloth = (fbm(u * 10, v * 10, seed, 3) - 0.5) * 0.14;
      // Painterly cloth folds (soft diagonal & horizontal fabric creases — no harsh vertical stripes)
      const fold = Math.sin((u * 4.5 + v * 6.5 + fbm(u * 4, v * 4, seed + 5, 2) * 2.2) * Math.PI) * 0.055;
      let l = 0.88 + weave + cloth + fold;

      // Baked top-to-bottom subtle shading (brighter shoulders, darker hem)
      l *= 0.82 + 0.22 * smoothstep(0.0, 0.9, v);

      // Subtle center placket / zipper seam at u = 0.5
      const centerDist = Math.abs(u - 0.5);
      if (centerDist < 0.015) l *= 0.85;
      else if (centerDist < 0.032) l *= 0.95;

      // Horizontal rib hem & collar band
      if (v < 0.09 || v > 0.92) l *= 0.82;
      // Subtle side seam shading
      if (Math.abs(u - 0.25) < 0.008 || Math.abs(u - 0.75) < 0.008) l *= 0.93;

      paintPixel(c, px, py, l, l * 0.995, l * 0.99);
    }
  }
  return applyPs2Compression(c, { blockStrength: 0.48, quantLevels: 24, grain: 0.025, seed });
}

/**
 * Hand-painted Y2K baggy denim / cargo pants texture: diagonal twill, knee fade,
 * seam stitching, waist creases, and subtle ankle grime.
 */
export function generateDenimTexture({ seed = 37 } = {}) {
  const c = createCanvas(SIZE);
  for (let py = 0; py < SIZE; py++) {
    const v = 1 - py / (SIZE - 1);
    for (let px = 0; px < SIZE; px++) {
      const u = px / (SIZE - 1);
      // Classic diagonal denim twill lines
      const twill = Math.sin((px + py * 1.6) * 1.45) * 0.024;
      const wash = (fbm(u * 8, v * 12, seed, 3) - 0.5) * 0.15;
      // Subtle knee/thigh worn fade highlight
      const kneeFade = Math.max(0, 1 - Math.hypot((u - 0.5) / 0.28, (v - 0.48) / 0.24)) * 0.12;
      // Horizontal whiskering creases near hips & behind knees
      const whisker = Math.sin(v * 26 + fbm(u * 5, v * 5, seed + 3, 2) * 2.5) * 0.032;
      let l = 0.84 + twill + wash + kneeFade + whisker;

      // Darker ankle cuff wear & street grime at very bottom
      l *= 0.74 + 0.28 * smoothstep(0.0, 0.22, v);
      // Darker waist crease at top
      if (v > 0.9) l *= 0.82;
      // Outer & inner leg seam stitching
      if (Math.abs(u - 0.25) < 0.012 || Math.abs(u - 0.75) < 0.012) l *= 0.76;

      paintPixel(c, px, py, l * 0.99, l * 0.995, l);
    }
  }
  return applyPs2Compression(c, { blockStrength: 0.5, quantLevels: 24, grain: 0.028, seed });
}

/**
 * Hand-painted PS2 directional hair strands texture.
 */
export function generateHairTexture({ seed = 53 } = {}) {
  const c = createCanvas(SIZE);
  for (let py = 0; py < SIZE; py++) {
    const v = 1 - py / (SIZE - 1);
    for (let px = 0; px < SIZE; px++) {
      const u = px / (SIZE - 1);
      const strands = (fbm(u * 34, v * 5, seed, 3) - 0.5) * 0.34;
      const fine = (hash2(px, Math.floor(py / 3), seed + 7) - 0.5) * 0.1;
      // Painted PS2 specular band across mid-crown
      const band = Math.max(0, 1 - Math.abs(v - 0.64) / 0.18) * 0.16;
      const rootAO = 0.68 + 0.32 * smoothstep(0.0, 0.35, v);
      const l = (0.78 + strands + fine + band) * rootAO;
      paintPixel(c, px, py, l, l, l);
    }
  }
  return applyPs2Compression(c, { blockStrength: 0.45, quantLevels: 22, grain: 0.02, seed });
}

/**
 * Hand-painted worn leather / cordura / chunky sneaker texture with stitched panel seams.
 */
export function generateLeatherTexture({ seed = 71 } = {}) {
  const c = createCanvas(SIZE);
  for (let py = 0; py < SIZE; py++) {
    const v = 1 - py / (SIZE - 1);
    for (let px = 0; px < SIZE; px++) {
      const u = px / (SIZE - 1);
      const grain = (fbm(u * 20, v * 20, seed, 3) - 0.5) * 0.16;
      const wear = (fbm(u * 5, v * 5, seed + 13, 2) - 0.5) * 0.12;
      let l = 0.86 + grain + wear;
      // Stitched border / seam lines
      const edge = Math.min(u, 1 - u, v, 1 - v);
      if (edge < 0.06) l *= 0.78;
      else if (Math.abs(edge - 0.085) < 0.012 && ((px + py) % 6 < 3)) l *= 1.1;
      l *= 0.82 + 0.2 * v;
      paintPixel(c, px, py, l, l * 0.99, l * 0.98);
    }
  }
  return applyPs2Compression(c, { blockStrength: 0.5, quantLevels: 24, grain: 0.026, seed });
}

// --- Zero-dependency PNG encoder (RGB8, standard CRC32 + zlib deflate) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, payload) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(payload.length, 0);
  const crcBuf = Buffer.concat([typeBytes, payload]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, typeBytes, payload, crc]);
}

export function encodePng(canvas) {
  const { size, data } = canvas;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 3 + 1);
    raw[rowOff] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 3;
      const dst = rowOff + 1 + x * 3;
      raw[dst] = Math.round(clamp(data[src]) * 255);
      raw[dst + 1] = Math.round(clamp(data[src + 1]) * 255);
      raw[dst + 2] = Math.round(clamp(data[src + 2]) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export const CHARACTER_TEXTURE_BUILDERS = {
  'ps2-face': () => generateFaceTexture({ stubble: false, seed: 11 }),
  'ps2-face-stubble': () => generateFaceTexture({ stubble: true, seed: 17 }),
  'ps2-outerwear': () => generateOuterwearTexture({ seed: 23 }),
  'ps2-denim': () => generateDenimTexture({ seed: 37 }),
  'ps2-hair': () => generateHairTexture({ seed: 53 }),
  'ps2-leather': () => generateLeatherTexture({ seed: 71 }),
};

export function writeCharacterTextures(outDir) {
  mkdirSync(outDir, { recursive: true });
  const written = [];
  for (const [name, build] of Object.entries(CHARACTER_TEXTURE_BUILDERS)) {
    const png = encodePng(build());
    const outPath = join(outDir, `${name}.png`);
    writeFileSync(outPath, png);
    written.push({ name, path: outPath, bytes: png.length });
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const materialsDir = join(dirname(fileURLToPath(import.meta.url)), '../../materials/characters');
  const files = writeCharacterTextures(materialsDir);
  for (const f of files) console.log(`wrote ${f.name}.png (${f.bytes} bytes)`);
}
