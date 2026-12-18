// The sky over San Francisco as a picture of light, for `world environment hdr`.
//
// Sunlight is followed through an atmosphere of the Earth's size and scattered by air,
// which is what makes noon blue and dusk red, and by haze, which puts a glow round the
// sun. Two decks of cloud ride over it, each lit by the sun as it stands at that height:
// redder and later than the sun on the ground, so they keep burning after the streets go
// dark. Ported from the GLSL sky of Fly for Fog; the numbers are the same.
import { noiseTexture, sampleNoise } from './noise.mjs';

// The air in kilometres, and scattering per kilometre at sea level for red, green and blue.
const GROUND = 6360, TOP = 6460;
const RAYLEIGH = [5.802e-3, 13.558e-3, 33.1e-3], RAYLEIGH_HEIGHT = 8;
const MIE = 3.996e-3, MIE_EXTINCTION = 4.4e-3, MIE_HEIGHT = 1.2, MIE_G = 0.8;
const OZONE = [0.65e-3, 1.881e-3, 0.085e-3];
/** Sunlight above the air; noon sun on the ground comes to about 4.9. */
const SUN = [5.6, 5.5, 5.35];
/** A camera exposes for the ground and lets the sky run bright. */
const SKY_GAIN = 2.6;
/** Heights of the cloud deck and the cirrus, in kilometres. */
const DECK = 2.7, CIRRUS = 9.2;
const LUT_W = 256, LUT_H = 128;

const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** What is left of each colour of sunlight after crossing the air to a point `altitude` km up, from a sun `sin` above its horizon. */
export function transmittance(sin, haze = 1, altitude = 0.02) {
  const r0 = GROUND + altitude, b = r0 * sin, end = -b + Math.sqrt(Math.max(0, b * b - r0 * r0 + TOP * TOP)), steps = 48;
  let ray = 0, mie = 0, ozone = 0;
  for (let i = 0; i < steps; i++) {
    const t = (end * (i + 0.5)) / steps, h = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * sin) - GROUND, dt = end / steps;
    ray += Math.exp(-h / RAYLEIGH_HEIGHT) * dt;
    mie += Math.exp(-h / MIE_HEIGHT) * dt * haze;
    ozone += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
  }
  return [0, 1, 2].map(c => Math.exp(-(RAYLEIGH[c] * ray + MIE_EXTINCTION * mie + OZONE[c] * ozone)));
}

/** The sun as it lights something `altitude` km up. Height sees over the curve of the Earth, so it stays lit after the ground is dark. */
function sunAt(sin, altitude) {
  const dip = Math.sqrt(1 - (GROUND / (GROUND + altitude)) ** 2);
  const t = transmittance(Math.max(sin, -dip + 0.005), 1, altitude), up = smoothstep(-dip - 0.05, -dip + 0.02, sin);
  return SUN.map((s, c) => s * t[c] * up);
}

/** The sun's colour times its strength on the ground: white at noon, amber low down, nothing once it has set. */
export function sunlight(sin, murk = 0) {
  const t = transmittance(Math.max(sin, -0.08), 1 + murk * 6), up = smoothstep(-0.035, 0.03, sin) * (1 - murk * 0.72);
  return SUN.map((s, c) => s * t[c] * up);
}

function sphere(o, d, r, far) {
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - r * r, q = b * b - c;
  if (q < 0) return -1;
  const s = Math.sqrt(q);
  return far ? -b + s : -b - s;
}

/** For every direction, the sunlight the air scatters toward the eye: 256 by 128, rows packed toward the horizon. */
function scatteringTable(sun, { murk, cameraKm }) {
  const table = new Float32Array(LUT_W * LUT_H * 3), night = 1 - smoothstep(-0.26, -0.06, sun[1]);
  const density = h => [Math.exp(-h / RAYLEIGH_HEIGHT), Math.exp(-h / MIE_HEIGHT) * (1 + murk * 6), Math.max(0, 1 - Math.abs(h - 25) / 15)];
  const extinction = od => [0, 1, 2].map(c => Math.exp(-(RAYLEIGH[c] * od[0] + MIE_EXTINCTION * od[1] + OZONE[c] * od[2])));
  const toSun = p => {
    if (sphere(p, sun, GROUND, false) > 0) return [0, 0, 0];
    const end = sphere(p, sun, TOP, true), od = [0, 0, 0];
    for (let i = 0; i < 6; i++) {
      const t = (end * (i + 0.5)) / 6, q = [p[0] + sun[0] * t, p[1] + sun[1] * t, p[2] + sun[2] * t];
      const den = density(Math.hypot(q[0], q[1], q[2]) - GROUND);
      for (let c = 0; c < 3; c++) od[c] += den[c] * (end / 6);
    }
    return extinction(od);
  };
  const dusk = 1 - smoothstep(0, 0.22, sun[1]), g = MIE_G;
  const blue = smoothstep(-0.3, -0.03, sun[1]) * (1 - smoothstep(-0.03, 0.1, sun[1]));
  const sunFlat = Math.hypot(sun[0], sun[2]) || 1;
  const day = smoothstep(-0.12, 0.12, sun[1]);
  for (let y = 0; y < LUT_H; y++) for (let x = 0; x < LUT_W; x++) {
    const az = ((x + 0.5) / LUT_W - 0.5) * 2 * Math.PI, v = ((y + 0.5) / LUT_H) * 2 - 1, el = Math.sign(v) * v * v * Math.PI * 0.5;
    const dir = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], eye = [0, GROUND + cameraKm, 0];
    let end = sphere(eye, dir, TOP, true);
    const ground = sphere(eye, dir, GROUND, false);
    if (ground > 0) end = ground;
    const mu = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2];
    const pr = (3 / (16 * Math.PI)) * (1 + mu * mu);
    const pm = (3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
    const light = [0, 0, 0], od = [0, 0, 0], steps = 28;
    for (let i = 0; i < steps; i++) {
      // Steps are short near the eye, where the air is thick, and long far away.
      const a = i / steps, b = (i + 1) / steps, t0 = end * a * a, t1 = end * b * b, t = (t0 + t1) / 2, dt = t1 - t0;
      const p = [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t], den = density(Math.hypot(...p) - GROUND);
      for (let c = 0; c < 3; c++) od[c] += den[c] * dt * 0.5;
      const through = extinction(od), lit = toSun(p);
      // Light scattered once toward the eye, and a little that has bounced about first and comes from everywhere.
      for (let c = 0; c < 3; c++) {
        light[c] += through[c] * lit[c] * (RAYLEIGH[c] * den[0] * (pr + 0.028 + 0.05 * dusk) + MIE * den[1] * (pm + 0.02 + 0.03 * dusk)) * dt;
        od[c] += den[c] * dt * 0.5;
      }
    }
    const up = Math.max(dir[1], 0), o = (y * LUT_W + x) * 3;
    const flat = Math.hypot(dir[0], dir[2]) || 1, away = Math.max(0, -(dir[0] * sun[0] + dir[2] * sun[2]) / (flat * sunFlat));
    const band = (dir[1] - 0.13) / 0.1, rose = blue * away * Math.exp(-band * band);
    const fogGrey = [0.31, 0.335, 0.36], nightBlue = [0.01, 0.017, 0.04], hour = [0.03, 0.055, 0.13], pink = [0.15, 0.06, 0.085];
    const lamps = [0.05, 0.04, 0.034], glow = night * Math.pow(1 - clamp01(dir[1]), 6);
    for (let c = 0; c < 3; c++) {
      let value = light[c] * SUN[c] * SKY_GAIN;
      // Fog greys the whole sky; the deep blue of night is left when the sun is down; the blue hour, and its band of
      // rose opposite the sun; and a city's own lamps lighting the haze low down.
      value = mix(value, fogGrey[c] * day * (0.75 + 0.25 * up), murk * 0.92);
      value += nightBlue[c] * (0.4 + 0.6 * night) * (1 - 0.5 * up) + hour[c] * blue * (0.5 + 0.5 * up) + pink[c] * rose + lamps[c] * glow;
      table[o + c] = value;
    }
  }
  return table;
}

function lookup(table, d, out) {
  const el = Math.asin(Math.min(1, Math.max(-1, d[1]))), v = Math.sign(el) * Math.sqrt(Math.abs(el) / (Math.PI / 2));
  const fx = (Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5) * LUT_W - 0.5, fy = Math.min(LUT_H - 1, Math.max(0, (v * 0.5 + 0.5) * LUT_H - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(LUT_H - 1, y0 + 1);
  const i0 = ((x0 % LUT_W) + LUT_W) % LUT_W, i1 = (i0 + 1) % LUT_W;
  for (let c = 0; c < 3; c++) {
    const a = table[(y0 * LUT_W + i0) * 3 + c], b = table[(y0 * LUT_W + i1) * 3 + c];
    const e = table[(y1 * LUT_W + i0) * 3 + c], f = table[(y1 * LUT_W + i1) * 3 + c];
    out[c] = mix(mix(a, b, tx), mix(e, f, tx), ty);
  }
  return out;
}

function rowMean(table, y) {
  const out = [0, 0, 0];
  for (let x = 0; x < LUT_W; x += 8) for (let c = 0; c < 3; c++) out[c] += table[(y * LUT_W + x) * 3 + c] * (8 / LUT_W);
  return out;
}

/** How strongly a droplet throws light forward, round the sun; 1 if it scattered evenly. */
const forward = (mu, g) => {
  const k = 1 + g * g - 2 * g * mu;
  return (1 - g * g) / (k * Math.sqrt(k));
};

/** Distance along a line of sight to a layer `h` metres up, on a round Earth: a layer meets the horizon. */
const shell = (dy, h, cameraM) => {
  const s = Math.max(dy, 0), r = 6360000 + Math.max(cameraM, 0), R = 6360000 + h;
  return Math.sqrt(Math.max(R * R - r * r * (1 - s * s), 0)) - r * s;
};

/**
 * Renders the sky into an equirectangular picture in the convention Three.js and Constructive3D use for
 * environment maps: row 0 is straight up, and the middle column looks east. `sun` is a unit vector
 * in scene axes (x east, y up, z south). Returns linear RGB and the colours of the zenith and the
 * horizon, which suit the haze of the same moment.
 */
export function skyImage({ sun, width = 1536, height = 768, cloud = 0.46, murk = 0, cameraHeightM = 2, noise = noiseTexture(), cityGlow = false }) {
  const norm = Math.hypot(...sun), s = sun.map(v => v / norm);
  const table = scatteringTable(s, { murk, cameraKm: 0.002 + Math.max(0, cameraHeightM) / 1000 });
  const zenith = rowMean(table, LUT_H - 6), horizon = rowMean(table, Math.round(LUT_H * 0.5 + LUT_H * 0.5 * Math.sqrt(0.05)));
  const sunColor = sunlight(s[1], murk), cloudSun = sunAt(s[1], DECK), cirrusSun = sunAt(s[1], CIRRUS);
  const night = 1 - smoothstep(-0.26, -0.06, s[1]), low = clamp01(1 - s[1] * 3.2), clear = 1 - murk;
  const above = [0, 1, 2].map(c => zenith[c] * 0.85 + horizon[c] * 0.42), lamps = [0.055, 0.042, 0.03].map(v => v * night);
  const ground = [0, 1, 2].map(c => (horizon[c] * 0.5 + sunColor[c] * Math.max(s[1], 0) * 0.32) * [0.22, 0.21, 0.2][c]);
  const sunFlat = Math.hypot(s[0], s[2]) || 1, toward = [s[0] / sunFlat, s[2] / sunFlat];
  const n = [0, 0, 0, 0], color = [0, 0, 0], haze = [0, 0, 0];
  const tex = (u, v, footprint) => sampleNoise(noise, u, v, footprint, n);
  const deckAt = (px, pz, fp) => {
    tex(px * 0.11, pz * 0.11, fp * 0.11);
    const wx = px + (n[0] - 0.5) * 0.55, wz = pz + (n[1] - 0.5) * 0.55;
    let v = tex(wx * 0.23, wz * 0.23, fp * 0.23)[0] * 0.62;
    v += tex(wx * 0.61 + 0.37, wz * 0.61 + 0.37, fp * 0.61)[0] * 0.38;
    v += (tex(wx * 1.9, wz * 1.9, fp * 1.9)[1] - 0.45) * 0.11;
    v += (tex(wx * 2.9 + 0.2, wz * 2.9 + 0.2, fp * 2.9)[0] - 0.5) * 0.13;
    // Whole regions of sky are clearer or more crowded than others.
    const lo = 1 - cloud + (tex(px * 0.031 + 0.5, pz * 0.031 + 0.5, fp * 0.031)[0] - 0.5) * 0.3;
    return smoothstep(lo, lo + 0.27, v) * (0.5 + 0.5 * smoothstep(lo + 0.1, lo + 0.42, v));
  };
  const data = new Float32Array(width * height * 3), step = Math.PI / height;
  for (let y = 0; y < height; y++) {
    const theta = Math.PI / 2 - (y + 0.5) * step, dy = Math.sin(theta), cy = Math.cos(theta);
    for (let x = 0; x < width; x++) {
      const phi = ((x + 0.5) / width - 0.5) * 2 * Math.PI, d = [cy * Math.cos(phi), dy, cy * Math.sin(phi)];
      lookup(table, d, color);
      const mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
      // What a polarising filter does: the blue a quarter of the way round from the sun is deepened.
      const pol = (1 - mu * mu) * 0.55 * smoothstep(0.05, 0.4, s[1]) * smoothstep(0, 0.25, d[1]) * clear;
      const filter = [0.6, 0.74, 0.97];
      for (let c = 0; c < 3; c++) color[c] = mix(color[c], color[c] * filter[c], pol);
      // The sun's disc and the glare round it.
      const disc = smoothstep(0.99985, 0.99994, mu), glare = mu > 0 ? Math.pow(mu, 1800) * 0.9 + Math.pow(mu, 90) * 0.04 : 0;
      const shine = (disc * 8 + glare) * smoothstep(-0.02, 0.02, d[1]);
      for (let c = 0; c < 3; c++) color[c] += sunColor[c] * shine;
      if (d[1] > 0.003) {
        const level = Math.hypot(d[0], 0.015, d[2]);
        lookup(table, [d[0] / level, 0.015 / level, d[2] / level], haze);
        // How far one pixel of this picture moves a point on each layer, so lookups are blurred to match, as mipmaps would.
        const rowSpan = (h, scale) => {
          const here = shell(dy, h, cameraHeightM) * cy, above = shell(Math.sin(theta + step), h, cameraHeightM) * Math.cos(theta + step);
          return Math.max(Math.abs(here - above), here * (2 * Math.PI / width)) / scale;
        };
        // Cirrus: ice, very high, combed out along the wind, thin enough to see the sky through.
        const t2 = shell(dy, CIRRUS * 1000, cameraHeightM), p2x = (d[0] * t2) / 16000, p2z = (d[2] * t2) / 16000;
        const qx = p2x * 0.8 + p2z * 0.6, qz = (p2z * 0.8 - p2x * 0.6) * 3.4, fp2 = rowSpan(CIRRUS * 1000, 16000) * 3.4;
        const ci = tex(qx * 0.19, qz * 0.19, fp2 * 0.19)[0] * 0.6 + tex(qx * 0.47 + 0.3, qz * 0.47 + 0.3, fp2 * 0.47)[0] * 0.4
          + (tex(p2x * 0.05, p2z * 0.05, fp2 * 0.05)[0] - 0.5) * 0.55;
        const a2 = smoothstep(0.5, 0.78, ci) * 0.6 * smoothstep(0.003, 0.06, d[1]);
        const k2 = Math.exp(-t2 / 160000), f2 = 0.2 + 0.04 * Math.min(forward(mu, 0.7), 7);
        // The deck: water cloud in broken fields. Its thick parts shade its thin ones, and a low sun lights it from below.
        const t1 = shell(dy, DECK * 1000, cameraHeightM), p1x = (d[0] * t1) / 5500, p1z = (d[2] * t1) / 5500, fp1 = rowSpan(DECK * 1000, 5500);
        const dens = deckAt(p1x, p1z, fp1);
        let a1 = 0;
        const c1 = [0, 0, 0];
        if (dens > 0.002) {
          const reach = 0.05 + 0.2 * low, ox = toward[0] * reach, oz = toward[1] * reach;
          const shade = deckAt(p1x + ox, p1z + oz, fp1) * 0.6 + deckAt(p1x + ox * 2.4, p1z + oz * 2.4, fp1) * 0.4, tau = dens * 5;
          const through = 1 / (1 + tau * 0.55), lit = mix(through, Math.exp(-shade * 2.3), low), k1 = Math.exp(-t1 / 70000);
          const f1 = 0.16 + 0.045 * Math.min(forward(mu, 0.72), 6.5);
          for (let c = 0; c < 3; c++) c1[c] = mix(haze[c], cloudSun[c] * f1 * lit + above[c] * mix(0.5, 1, through) + lamps[c], k1);
          a1 = (1 - Math.exp(-tau * 1.4)) * smoothstep(0.003, 0.035, d[1]);
        }
        const a = 1 - (1 - a1) * (1 - a2);
        if (a > 1e-4) for (let c = 0; c < 3; c++) {
          const c2 = mix(haze[c], cirrusSun[c] * f2 + above[c] * 0.55 + lamps[c] * 0.3, k2);
          color[c] = mix(color[c], (c2 * a2 * (1 - a1) + c1[c] * a1) / a, a);
        }
        if (cityGlow && night > 0) {
          const glow = Math.exp(-dy * 9) * night;
          const horizon = Math.exp(-dy * 5) * Math.pow(Math.max(0, -d[2]), 8) * night;
          const clouds = (a1 * 0.75 + a2 * 1.8) * night;
          const hash = Math.imul((x ^ 0xa5) + Math.imul(y, 65537), 0x45d9f3b);
          const seed = (Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0) / 2 ** 32;
          const star = Math.max(0, (seed - 0.9995) * 270) * (1 - a) * smoothstep(0.10, 0.35, dy) * night;
          color[0] += 0.08 * glow + 0.30 * horizon + (0.015 + 0.12 * horizon) * clouds + star;
          color[1] += 0.012 * glow + 0.023 * clouds + star;
          color[2] += 0.06 * night + 0.08 * glow + 0.14 * horizon + 0.17 * clouds + star * 1.2;
        }
      }
      // Below the horizon, the sea: San Francisco is seen across water, and a scene's own water plane stops short of
      // the horizon. Water mirrors the sky by Fresnel's law, nearly all of it at a glancing angle, with the sun's path on it.
      const o = (y * width + x) * 3, under = smoothstep(0.0015, -0.0015, d[1]);
      if (under > 0) {
        lookup(table, [d[0], -d[1], d[2]], haze);
        const f = 0.02 + 0.98 * Math.pow(1 - Math.min(1, -d[1]), 5), r = d[0] * s[0] - d[1] * s[1] + d[2] * s[2];
        const path = r > 0 ? Math.pow(r, 300) * 1.2 + Math.pow(r, 30) * 0.06 : 0;
        for (let c = 0; c < 3; c++) color[c] = mix(color[c], mix(ground[c] * 0.08, haze[c] + sunColor[c] * path, f), under);
      }
      for (let c = 0; c < 3; c++) data[o + c] = color[c];
    }
  }
  return { width, height, data, zenith, horizon, sunlight: sunColor };
}
