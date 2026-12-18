/**
 * The sky, and everything that takes its colour from the sky.
 *
 * The colour of the air is worked out, not painted: sunlight is followed through an
 * atmosphere of the Earth's size, scattered by air (which is why noon is blue and dusk is
 * red) and by haze (which is why there is a glow round the sun), and the answer for every
 * direction is kept in one small picture, redrawn as the sun moves. The dome, the haze
 * over the city, the water's mirror and the light that falls on a wall all read that same
 * picture through `skyColor`, and the sun's own colour comes from the same air, so noon,
 * dusk and night cannot disagree between them.
 *
 * Two layers of cloud ride over it: a broken deck at 2.7 km and combed cirrus at 9 km.
 * Each is lit by the sun as it is at that height, which is redder and later than the sun
 * on the ground, so the clouds are still burning after the streets have gone dark.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const vec = (v) => `vec3(${v.map(f).join(', ')})`;
// The air, in kilometres. Scattering per kilometre at sea level for red, green and blue.
const GROUND = 6360, TOP = 6460, RAYLEIGH = [5.802e-3, 13.558e-3, 33.1e-3], RAYLEIGH_HEIGHT = 8, MIE = 3.996e-3, MIE_EXTINCTION = 4.4e-3, MIE_HEIGHT = 1.2, MIE_G = 0.8, OZONE = [0.65e-3, 1.881e-3, 0.085e-3];
/** Sunlight above the air, in the units the scene is lit in: it makes noon sun about 4.9 on the ground. */
const SUN = [5.6, 5.5, 5.35];
/** A camera exposes for the ground and lets the sky run bright; this is that, for the sky's own radiance. */
const SKY_GAIN = 2.6;
const MOON = { color: [0.55, 0.68, 1.0], power: 0.3 };
const LUT_W = 256, LUT_H = 128;
/** Heights of the two cloud layers, in kilometres. */
const DECK = 2.7, CIRRUS = 9.2;
/**
 * How much of each colour of sunlight is left after coming through the air to a point
 * `altitude` kilometres up, from a sun `sin` of an angle above that point's horizon.
 */
function transmittance(sin, haze, altitude = 0.02) {
    const r0 = GROUND + altitude, b = r0 * sin, end = -b + Math.sqrt(Math.max(0, b * b - r0 * r0 + TOP * TOP)), N = 48;
    let ray = 0, mie = 0, ozone = 0;
    for (let i = 0; i < N; i++) {
        const t = (end * (i + 0.5)) / N, h = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * sin) - GROUND, dt = end / N;
        ray += Math.exp(-h / RAYLEIGH_HEIGHT) * dt;
        mie += Math.exp(-h / MIE_HEIGHT) * dt * haze;
        ozone += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
    }
    return [0, 1, 2].map((c) => Math.exp(-(RAYLEIGH[c] * ray + MIE_EXTINCTION * mie + OZONE[c] * ozone)));
}
/** The sun as it lights something `altitude` kilometres up. Height sees over the curve of the Earth, so it is lit after the ground is dark. */
function sunAt(sin, altitude, out) {
    // Geometry says a cloud goes dark the moment the sun drops below its horizon. Light bent and scattered round the curve of
    // the Earth keeps it glowing for some minutes more, redder all the time, and that afterglow is kept here.
    const dip = Math.sqrt(1 - (GROUND / (GROUND + altitude)) ** 2), t = transmittance(Math.max(sin, -dip + 0.005), 1, altitude), up = smoothstep(-dip - 0.05, -dip + 0.02, sin);
    return out.set(SUN[0] * t[0] * up, SUN[1] * t[1] * up, SUN[2] * t[2] * up);
}
export class SkyState {
    sunDir = new THREE.Vector3(0, 1, 0);
    /** The direction light is coming from: the sun by day, the moon by night. */
    lightDir = new THREE.Vector3(0, 1, 0);
    lightColor = new THREE.Color();
    lightPower = 1;
    /** 0 by day, 1 in full night. The stars and the moon read this. */
    night = 0;
    /** 0 by day, 1 once the city's lamps and windows are lit. */
    lamps = 0;
    /** How much fog stands between the viewer and the sky, 0 to 1. */
    murk = 0;
    uniforms = {
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        /** The sun as it reaches the ground: its colour times its strength. Zero at night. */
        uSunColor: { value: new THREE.Vector3() },
        /** The same sun as it reaches the cloud deck and the cirrus. */
        uCloudSun: { value: new THREE.Vector3() },
        uCirrusSun: { value: new THREE.Vector3() },
        /** The mean colour of the sky overhead and at the horizon, read back from the picture of the sky. */
        uZenith: { value: new THREE.Vector3(0.06, 0.14, 0.34) },
        uHorizon: { value: new THREE.Vector3(0.3, 0.4, 0.55) },
        uNight: { value: 0 },
        /** 0 by day, 1 once the lamps and windows of the city are lit, which is at sunset and well before the stars. */
        uLamps: { value: 0 },
        uSkyTime: { value: 0 },
        /** How much of the sky the cloud deck covers, 0 to 1. */
        uCloud: { value: 0.46 },
        uMurk: { value: 0 },
        /** Where the viewer is, so the clouds pass overhead as the player flies. */
        uSkyCam: { value: new THREE.Vector3() },
        tSky: { value: null },
        tNoise: { value: null },
    };
    target = new THREE.WebGLRenderTarget(LUT_W, LUT_H, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
    quad;
    lutUniforms = { uSunDir: this.uniforms.uSunDir, uMurk: this.uniforms.uMurk, uNight: this.uniforms.uNight, uCamKm: { value: 0.002 } };
    stamp = { x: 9, y: 9, z: 9, murk: -1, km: -1 };
    constructor() {
        this.uniforms.tSky.value = this.target.texture;
        this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.lutUniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LUT_FRAGMENT }));
        this.setSun([0, 1, 0], 0);
    }
    /**
     * Puts the sun where `direction` says (x east, y up, z south, as Constructive3D's solar model gives it) and works out
     * everything that follows from that: the colour of its light, the moon, the night and the lamps.
     */
    setSun(direction, murk = this.murk) {
        this.murk = murk;
        const u = this.uniforms;
        this.sunDir.set(direction[0], direction[1], direction[2]).normalize();
        const e = this.sunDir.y, night = 1 - smoothstep(-0.26, -0.06, e);
        this.night = night;
        u.uNight.value = night;
        u.uMurk.value = murk;
        u.uSunDir.value.copy(this.sunDir);
        const lamps = this.lamps = 1 - smoothstep(-0.1, 0.03, e);
        u.uLamps.value = lamps;
        // The sun's colour is whatever the air has left of it: white at noon, amber low down, gone below the horizon.
        const t = transmittance(Math.max(e, -0.08), 1 + murk * 6), up = smoothstep(-0.035, 0.03, e) * (1 - murk * 0.72);
        const sun = [SUN[0] * t[0] * up, SUN[1] * t[1] * up, SUN[2] * t[2] * up], power = Math.max(sun[0], sun[1], sun[2]);
        u.uSunColor.value.set(sun[0], sun[1], sun[2]);
        sunAt(e, DECK, u.uCloudSun.value);
        sunAt(e, CIRRUS, u.uCirrusSun.value);
        // The moon takes over as soon as the sun has set, so dusk is dim and never black.
        if (power < 0.02) {
            this.lightDir.set(-this.sunDir.x, Math.max(0.42, -this.sunDir.y), -this.sunDir.z).normalize();
            this.lightColor.setRGB(MOON.color[0], MOON.color[1], MOON.color[2]);
            this.lightPower = MOON.power * smoothstep(0.25, 1, lamps) * (1 - murk * 0.5);
        }
        else {
            this.lightDir.copy(this.sunDir);
            if (this.lightDir.y < 0.05) {
                this.lightDir.y = 0.05;
                this.lightDir.normalize();
            }
            this.lightColor.setRGB(sun[0] / power, sun[1] / power, sun[2] / power);
            this.lightPower = power;
        }
    }
    /** Redraws the picture of the sky if the sun, the weather or the viewer's height has changed enough to show. Returns true if it did. */
    render(renderer, cameraHeight) {
        const s = this.sunDir, st = this.stamp, km = 0.002 + Math.max(0, cameraHeight) / 1000;
        if (Math.abs(s.x - st.x) + Math.abs(s.y - st.y) + Math.abs(s.z - st.z) < 0.003 && Math.abs(this.murk - st.murk) < 0.01 && Math.abs(km - st.km) < 0.03)
            return false;
        st.x = s.x;
        st.y = s.y;
        st.z = s.z;
        st.murk = this.murk;
        st.km = km;
        this.lutUniforms.uCamKm.value = km;
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(this.target);
        this.quad.render(renderer);
        // A few points of the picture come back to the processor, for the things that want the sky as one colour.
        const row = new Uint16Array(LUT_W * 4), mean = (v, y) => {
            renderer.readRenderTargetPixels(this.target, 0, y, LUT_W, 1, row);
            v.set(0, 0, 0);
            for (let k = 0; k < LUT_W; k += 8) {
                v.x += THREE.DataUtils.fromHalfFloat(row[k * 4]);
                v.y += THREE.DataUtils.fromHalfFloat(row[k * 4 + 1]);
                v.z += THREE.DataUtils.fromHalfFloat(row[k * 4 + 2]);
            }
            v.multiplyScalar(8 / LUT_W);
        };
        mean(this.uniforms.uZenith.value, LUT_H - 6);
        mean(this.uniforms.uHorizon.value, Math.round(LUT_H * 0.5 + LUT_H * 0.5 * Math.sqrt(0.05)));
        renderer.setRenderTarget(before);
        return true;
    }
    /** The colour distant things fade into: the sky at the horizon. */
    fogColor(out) { const h = this.uniforms.uHorizon.value; return out.setRGB(h.x, h.y, h.z); }
    /** How bright the sky is as a whole, 0 to about 1: for the lights that stand in for it. */
    get daylight() { return clamp01(this.uniforms.uHorizon.value.y / 0.4); }
    /** 1 while the sun is within a hand's breadth of the horizon, 0 at noon and at night: the hours worth lingering in. */
    get golden() { const e = this.sunDir.y; return smoothstep(-0.1, 0.0, e) * (1 - smoothstep(0.1, 0.34, e)); }
}
/** Draws the picture: for every direction, the sunlight scattered toward the eye along that line of sight. */
const LUT_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec3 uSunDir;
uniform float uMurk, uNight, uCamKm;
const float PI = 3.14159265, RG = ${f(GROUND)}, RT = ${f(TOP)};
const vec3 BR = ${vec(RAYLEIGH)}, BO = ${vec(OZONE)};
vec3 density(float h) { return vec3(exp(-h / ${f(RAYLEIGH_HEIGHT)}), exp(-h / ${f(MIE_HEIGHT)}) * (1.0 + uMurk * 6.0), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
/** Distance along a ray to a sphere round the Earth's middle, or -1. */
float sphere(vec3 o, vec3 d, float r, bool far) { float b = dot(o, d), c = dot(o, o) - r * r, q = b * b - c; if (q < 0.0) return -1.0; q = sqrt(q); return far ? -b + q : -b - q; }
vec3 toSun(vec3 p) {
  if (sphere(p, uSunDir, RG, false) > 0.0) return vec3(0.0);
  float end = sphere(p, uSunDir, RT, true); vec3 od = vec3(0.0);
  for (int i = 0; i < 6; i++) { float t = end * (float(i) + 0.5) / 6.0; od += density(length(p + uSunDir * t) - RG) * (end / 6.0); }
  return exp(-(BR * od.x + ${f(MIE_EXTINCTION)} * od.y + BO * od.z));
}
void main() {
  // Across: all the way round. Up: from straight down to straight up, with most of the rows near the horizon.
  float az = (vUv.x - 0.5) * 2.0 * PI, v = vUv.y * 2.0 - 1.0, el = sign(v) * v * v * PI * 0.5;
  vec3 dir = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)), eye = vec3(0.0, RG + uCamKm, 0.0);
  float end = sphere(eye, dir, RT, true), ground = sphere(eye, dir, RG, false);
  if (ground > 0.0) end = ground;
  float mu = dot(dir, uSunDir), pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu), g = ${f(MIE_G)};
  float pm = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  vec3 light = vec3(0.0), od = vec3(0.0);
  // After sunset the high air is still lit, and light that has bounced about in it reaches the ground from everywhere.
  // That second-hand light is what makes twilight pink and long instead of grey and short.
  float dusk = 1.0 - smoothstep(0.0, 0.22, uSunDir.y);
  const int N = 28;
  for (int i = 0; i < N; i++) {
    // Steps are short near the eye, where the air is thick, and long far away.
    float a = float(i) / float(N), b = float(i + 1) / float(N), t0 = end * a * a, t1 = end * b * b, t = (t0 + t1) * 0.5, dt = t1 - t0;
    vec3 p = eye + dir * t, den = density(length(p) - RG);
    od += den * dt * 0.5;
    vec3 through = exp(-(BR * od.x + ${f(MIE_EXTINCTION)} * od.y + BO * od.z)), sun = toSun(p);
    // Light scattered once toward the eye, and a little more that has bounced about first and comes from everywhere.
    light += through * sun * (BR * den.x * (pr + 0.028 + 0.05 * dusk) + ${f(MIE)} * den.y * (pm + 0.02 + 0.03 * dusk)) * dt;
    od += den * dt * 0.5;
  }
  vec3 c = light * ${vec(SUN)} * ${f(SKY_GAIN)};
  // Fog greys the whole sky and takes the sun out of it.
  float day = smoothstep(-0.12, 0.12, uSunDir.y);
  c = mix(c, vec3(0.31, 0.335, 0.36) * day * (0.75 + 0.25 * max(dir.y, 0.0)), uMurk * 0.92);
  // What is left when the sun is well down: the deep blue of a moonlit night.
  c += vec3(0.01, 0.017, 0.04) * (0.4 + 0.6 * uNight) * (1.0 - 0.5 * max(dir.y, 0.0));
  // The blue hour. After sunset the only light left has come the long way through the ozone, which takes the orange out of
  // it, and has then been scattered down from the high air: a deep even blue overhead, and for a while a band of rose low
  // in the sky opposite the sun.
  float blue = smoothstep(-0.3, -0.03, uSunDir.y) * (1.0 - smoothstep(-0.03, 0.1, uSunDir.y));
  c += vec3(0.03, 0.055, 0.13) * blue * (0.5 + 0.5 * max(dir.y, 0.0));
  float away = max(0.0, -dot(normalize(dir.xz + 1e-5), normalize(uSunDir.xz + 1e-5))), band = (dir.y - 0.13) / 0.1;
  c += vec3(0.15, 0.06, 0.085) * blue * away * exp(-band * band);
  // A city is never dark: its own lamps light the haze low in the sky.
  c += vec3(0.05, 0.04, 0.034) * uNight * pow(1.0 - clamp(dir.y, 0.0, 1.0), 6.0);
  gl_FragColor = vec4(c, 1.0);
}
`;
/**
 * Declares the uniforms, `vec3 skyColor(vec3 dir)` for the light the clear sky gives from
 * a direction, and `vec4 skyClouds(vec3 dir)` for the clouds in front of it: their colour,
 * and in alpha how much of the sky they hide.
 */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudSun;
uniform vec3 uCirrusSun;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uNight;
uniform float uLamps;
uniform float uSkyTime;
uniform float uCloud;
uniform float uMurk;
uniform vec3 uSkyCam;
uniform sampler2D tSky;
uniform sampler2D tNoise;
vec3 skyColor(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0)), v = sign(el) * sqrt(abs(el) / 1.5707963);
  return texture2D(tSky, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, v * 0.5 + 0.5)).rgb;
}
/** How strongly light is thrown forward, round the sun, by a droplet: 1 if it scattered evenly. */
float skyForward(float mu, float g) { float k = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (k * sqrt(k)); }
/** Distance along a line of sight to a layer \`h\` metres overhead, on a round Earth: a layer meets the horizon, it does not run on for ever. */
float skyShell(vec3 d, float h) { float s = max(d.y, 0.0), r = 6360000.0 + max(uSkyCam.y, 0.0), R = 6360000.0 + h; return sqrt(max(R * R - r * r * (1.0 - s * s), 0.0)) - r * s; }
/** How thick the cloud deck is over a point. p is in units of 5.5 km. */
float skyDeck(vec2 p) {
  vec2 w = p + (texture2D(tNoise, p * 0.11).rg - 0.5) * 0.55;
  float n = texture2D(tNoise, w * 0.23).r * 0.62 + texture2D(tNoise, w * 0.61 + 0.37).r * 0.38 + (texture2D(tNoise, w * 1.9).g - 0.45) * 0.11 + (texture2D(tNoise, w * 2.9 + 0.2).r - 0.5) * 0.13;
  // Whole regions of sky are clearer or more crowded than others.
  float lo = 1.0 - uCloud + (texture2D(tNoise, p * 0.031 + 0.5).r - 0.5) * 0.3;
  return smoothstep(lo, lo + 0.27, n) * (0.5 + 0.5 * smoothstep(lo + 0.1, lo + 0.42, n));
}
vec4 skyClouds(vec3 d) {
  if (d.y <= 0.003) return vec4(0.0);
  vec2 wind = vec2(uSkyTime * 0.0021, uSkyTime * 0.0008);
  float mu = dot(d, uSunDir), low = clamp(1.0 - uSunDir.y * 3.2, 0.0, 1.0);
  vec3 above = uZenith * 0.85 + uHorizon * 0.42, lamps = vec3(0.055, 0.042, 0.03) * uNight;
  vec3 haze = skyColor(normalize(vec3(d.x, 0.015, d.z)));

  // Cirrus: ice, very high, combed out along the wind, thin enough to see the sky through.
  float t2 = skyShell(d, ${f(CIRRUS * 1000)});
  vec2 p2 = (uSkyCam.xz + d.xz * t2) / 16000.0 + wind * 0.5, q2 = vec2(p2.x * 0.8 + p2.y * 0.6, (p2.y * 0.8 - p2.x * 0.6) * 3.4);
  float ci = texture2D(tNoise, q2 * 0.19).r * 0.6 + texture2D(tNoise, q2 * 0.47 + 0.3).r * 0.4 + (texture2D(tNoise, p2 * 0.05).r - 0.5) * 0.55;
  float a2 = smoothstep(0.5, 0.78, ci) * 0.6 * smoothstep(0.003, 0.06, d.y);
  vec3 c2 = uCirrusSun * (0.2 + 0.04 * min(skyForward(mu, 0.7), 7.0)) + above * 0.55 + lamps * 0.3;
  c2 = mix(haze, c2, exp(-t2 / 160000.0));

  // The deck: water cloud, broken into fields. Its thick parts shade its thin ones, and a low sun lights it from underneath.
  float t1 = skyShell(d, ${f(DECK * 1000)});
  vec2 p1 = (uSkyCam.xz + d.xz * t1) / 5500.0 + wind;
  float dens = skyDeck(p1), a1 = 0.0; vec3 c1 = vec3(0.0);
  if (dens > 0.002) {
    vec2 toSun = normalize(uSunDir.xz + 1e-5) * (0.05 + 0.2 * low);
    float shade = skyDeck(p1 + toSun) * 0.6 + skyDeck(p1 + toSun * 2.4) * 0.4, tau = dens * 5.0;
    // Light that has soaked down through the cloud, against light that strikes its underside directly.
    float through = 1.0 / (1.0 + tau * 0.55), lit = mix(through, exp(-shade * 2.3), low);
    c1 = uCloudSun * (0.16 + 0.045 * min(skyForward(mu, 0.72), 6.5)) * lit + above * mix(0.5, 1.0, through) + lamps;
    c1 = mix(haze, c1, exp(-t1 / 70000.0));
    a1 = (1.0 - exp(-tau * 1.4)) * smoothstep(0.003, 0.035, d.y);
  }
  float a = 1.0 - (1.0 - a1) * (1.0 - a2);
  return a < 1e-4 ? vec4(0.0) : vec4((c2 * a2 * (1.0 - a1) + c1 * a1) / a, a);
}
`;
/** The dome that is drawn. It rides with the camera and writes no depth. */
export function createSkyDome(state) {
    const material = new THREE.ShaderMaterial({
        uniforms: state.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
        fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float s = dot(d, uSunDir), clear = 1.0 - uMurk;
        // What a polarising filter does for a landscape photograph: the blue a quarter of the way round from the sun is deepened,
        // which is what makes a white cloud stand off the sky behind it.
        c = mix(c, c * vec3(0.6, 0.74, 0.97), (1.0 - s * s) * 0.55 * smoothstep(0.05, 0.4, uSunDir.y) * smoothstep(0.0, 0.25, d.y) * clear);
        // Stars, each with its own brightness and a slow twinkle, and the pale band of the galaxy across them.
        vec3 md = normalize(vec3(-uSunDir.x, max(0.42, -uSunDir.y), -uSunDir.z));
        vec2 sp = d.xz / (abs(d.y) + 0.35) * 110.0, cell = floor(sp);
        float seed = texture2D(tNoise, (cell + 0.5) / 256.0).a, big = step(0.992, seed);
        float star = big * smoothstep(0.42, 0.05, length(fract(sp) - 0.5)) * (0.5 + 0.5 * sin(uSkyTime * (1.5 + seed * 4.0) + seed * 60.0)) * (0.5 + 1.6 * fract(seed * 91.7));
        float band = pow(max(0.0, 1.0 - abs(dot(d, normalize(vec3(0.5, 0.35, 0.8))))), 6.0) * (0.5 + texture2D(tNoise, d.xz * 0.9).r);
        c += (vec3(0.85, 0.92, 1.0) * star * 1.7 + vec3(0.07, 0.08, 0.12) * band) * uNight * smoothstep(0.02, 0.3, d.y) * clear;
        // The moon, with a soft ring of light round it.
        float m = dot(d, md);
        c += vec3(0.92, 0.95, 1.0) * (smoothstep(0.99955, 0.9997, m) * 2.4 + pow(max(m, 0.0), 260.0) * 0.3 + pow(max(m, 0.0), 24.0) * 0.03) * uNight * (1.0 - uMurk * 0.8);
        // The sun's disc and the glare round it.
        float disc = smoothstep(0.99985, 0.99994, s);
        c += uSunColor * (disc * 8.0 + pow(max(s, 0.0), 1800.0) * 0.9 + pow(max(s, 0.0), 90.0) * 0.04) * smoothstep(-0.02, 0.02, d.y);
        vec4 cloud = skyClouds(d);
        c = mix(c, cloud.rgb, cloud.a);
        gl_FragColor = vec4(c, 1.0);
      }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    dome.matrixAutoUpdate = false;
    return dome;
}
/**
 * A copy of the sky for lighting: no sun disc (the sun is its own light), cloud as it is
 * overhead, and below the horizon the dull ground a street actually reflects.
 */
export function createEnvironmentScene(state) {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.ShaderMaterial({
        uniforms: state.uniforms,
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vDir; ${SKY_GLSL} void main() { vec3 d = normalize(vDir); vec3 c = skyColor(vec3(d.x, max(d.y, 0.0), d.z)); vec4 cloud = skyClouds(d); c = mix(c, cloud.rgb, cloud.a); vec3 ground = (uHorizon * 0.5 + uSunColor * max(uSunDir.y, 0.0) * 0.32) * vec3(0.22, 0.21, 0.2); c = mix(c, ground, smoothstep(0.02, -0.12, d.y)); gl_FragColor = vec4(c, 1.0); }`,
    })));
    return scene;
}
