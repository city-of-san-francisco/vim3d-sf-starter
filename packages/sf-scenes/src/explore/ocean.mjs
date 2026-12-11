/**
 * Open water, worked out the way an oceanographer describes it and kept as textures.
 *
 * A wind-blown sea is thousands of trains of waves of different lengths and headings laid
 * over one another, each moving at the speed its length gives it: long waves outrun short
 * ones. That last fact is what makes water look like water, and it is what a scrolling
 * picture of ripples cannot do. `buildWaveTile` adds up about 480 such trains for a square
 * of sea, by a Fourier transform, at 96 moments of a loop, and keeps the height and slope
 * of the surface for each. Every train's frequency is rounded to a whole number of turns
 * per loop, so the last moment runs into the first.
 *
 * Deep-water waves have no scale of their own: a square ten times the size behaves the
 * same, only √10 times slower. So the one tile serves for every size of wave. The shader
 * lays it down six times, from 89 m across to half a metre, each turned a little and none
 * a multiple of another, and the sum has waves from 44 m long to 4 cm.
 *
 * Crests are sharpened the way real ones are: each point of the surface is carried toward
 * the crest it belongs to. Where that folds the surface over, the wave is breaking, and
 * the tile keeps how near each point is to that, for whitecaps.
 *
 * `buildFoam` draws foam: walls of bubbles in two sizes, loose bubbles, and streaks.
 */
import * as THREE from 'three';
export const TILE_N = 128, TILE_T = 96;
/** The slowest turn any train makes, in the tile's own time, where the tile is one unit long and gravity is one. */
const OMEGA0 = 0.5;
/** How far a point is carried toward its crest, as a multiple of the textbook amount. One layer by itself is gentle, so it takes about twice that to bring its sharpest crests near to folding. */
const CHOP = 2.0;
/** How steep one layer of waves is before its crests are sharpened: the root of the mean of the slope squared. */
const SLOPE = 0.085;
/** The largest slope the tile can hold. */
const SLOPE_RANGE = 0.9;
function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Returns a function that turns an n-by-n table of wave strengths into the surface they make, in place. n is a power of two. */
function inverseTransform(n) {
    const bits = Math.round(Math.log2(n)), rev = new Uint16Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        let r = 0;
        for (let b = 0; b < bits; b++)
            if (i & (1 << b))
                r |= 1 << (bits - 1 - b);
        rev[i] = r;
    }
    for (let i = 0; i < n / 2; i++) {
        cos[i] = Math.cos((2 * Math.PI * i) / n);
        sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    const line = (R, M, off, stride) => {
        for (let i = 0; i < n; i++) {
            const s = off + rev[i] * stride;
            re[i] = R[s];
            im[i] = M[s];
        }
        for (let len = 2; len <= n; len <<= 1) {
            const half = len >> 1, step = n / len;
            for (let i = 0; i < n; i += len)
                for (let k = 0; k < half; k++) {
                    const wr = cos[k * step], wi = sin[k * step], a = i + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
                    re[b] = re[a] - xr;
                    im[b] = im[a] - xi;
                    re[a] += xr;
                    im[a] += xi;
                }
        }
        for (let i = 0; i < n; i++) {
            const s = off + i * stride;
            R[s] = re[i];
            M[s] = im[i];
        }
    };
    return (R, M) => { for (let j = 0; j < n; j++)
        line(R, M, j * n, 1); for (let i = 0; i < n; i++)
        line(R, M, i, n); };
}
export function buildWaveTile() {
    const N = TILE_N, T = TILE_T, NN = N * N, transform = inverseTransform(N), rand = rng(20261009);
    // The trains. Wavelengths run from half the tile to a twelfth of it, with the ends of that range faded in. The shortest
    // still turns only seventeen times in the loop, so between one of the 96 moments and the next no wave moves far.
    const at = [], back = [], amp = [], turns = [], kx = new Float64Array(NN), kz = new Float64Array(NN);
    for (let m = -N / 2; m < N / 2; m++)
        for (let n = -N / 2; n < N / 2; n++) {
            const r = Math.hypot(n, m);
            if (r < 1.5 || r > 12.5)
                continue;
            // A train with wave number k moves along -k. Most go with the wind, which blows along +x here; a few go against it.
            const along = -n / r, spread = 0.1 + 0.9 * Math.max(0, along) ** 2, size = (smooth(1.5, 3, r) * (1 - smooth(9, 12.5, r)) * Math.sqrt(spread)) / (r * r);
            const u = Math.max(1e-9, rand()), v = rand(), g = Math.sqrt(-2 * Math.log(u)) * size, idx = ((m + N) % N) * N + ((n + N) % N);
            at.push(idx);
            back.push(((-m + N) % N) * N + ((-n + N) % N));
            amp.push(g * Math.cos(2 * Math.PI * v), g * Math.sin(2 * Math.PI * v));
            turns.push(Math.max(1, Math.round(Math.sqrt(2 * Math.PI * r) / OMEGA0)));
            kx[idx] = n / r;
            kz[idx] = m / r;
        }
    const count = at.length, cosT = new Float64Array(T), sinT = new Float64Array(T);
    for (let s = 0; s < T; s++) {
        cosT[s] = Math.cos((2 * Math.PI * s) / T);
        sinT[s] = Math.sin((2 * Math.PI * s) / T);
    }
    const hr = new Float64Array(NN), hi = new Float64Array(NN), xr = new Float64Array(NN), xi = new Float64Array(NN), zr = new Float64Array(NN), zi = new Float64Array(NN);
    /** The surface at moment `s` of the loop: height in `hr`, and how far each point is carried sideways in `xr` and `zr`. */
    const surface = (s, gain) => {
        hr.fill(0);
        hi.fill(0);
        xr.fill(0);
        xi.fill(0);
        zr.fill(0);
        zi.fill(0);
        for (let k = 0; k < count; k++) {
            const q = (turns[k] * s) % T, c = cosT[q], sn = sinT[q], a = amp[k * 2] * gain, b = amp[k * 2 + 1] * gain, re = a * c - b * sn, im = a * sn + b * c;
            hr[at[k]] += re;
            hi[at[k]] += im;
            hr[back[k]] += re;
            hi[back[k]] -= im;
        }
        for (let k = 0; k < count; k++) {
            const i = at[k];
            xr[i] = hi[i] * kx[i];
            xi[i] = -hr[i] * kx[i];
            zr[i] = hi[i] * kz[i];
            zi[i] = -hr[i] * kz[i];
        }
        transform(hr, hi);
        transform(xr, xi);
        transform(zr, zi);
    };
    const wrap = (i) => (i + N) % N;
    // One moment first, to find how strong to make the trains for the steepness asked for.
    surface(0, 1);
    let slope2 = 0, height2 = 0;
    for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
            const k = j * N + i, sx = ((hr[j * N + wrap(i + 1)] - hr[j * N + wrap(i - 1)]) * N) / 2, sz = ((hr[wrap(j + 1) * N + i] - hr[wrap(j - 1) * N + i]) * N) / 2;
            slope2 += sx * sx + sz * sz;
            height2 += hr[k] * hr[k];
        }
    const gain = SLOPE / Math.sqrt(slope2 / NN), heightRange = 6 * Math.sqrt(height2 / NN) * gain;
    const data = new Uint8Array(NN * T * 4), sum = new Float32Array(NN), weight = new Float32Array(NN), fold = new Float32Array(NN), chopped = new Float32Array(NN);
    for (let s = 0; s < T; s++) {
        surface(s, gain);
        // Carry each point toward its crest and put its height down where it lands. Where the surface would fold, the point is foam.
        sum.fill(0);
        weight.fill(0);
        fold.fill(0);
        for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
                const k = j * N + i, il = j * N + wrap(i - 1), ir = j * N + wrap(i + 1), ju = wrap(j - 1) * N + i, jd = wrap(j + 1) * N + i, half = (CHOP * N) / 2;
                const jac = (1 + (xr[ir] - xr[il]) * half) * (1 + (zr[jd] - zr[ju]) * half) - (xr[jd] - xr[ju]) * half * ((zr[ir] - zr[il]) * half), foam = Math.min(1, Math.max(0, 1 - jac));
                const px = i + CHOP * xr[k] * N, pz = j + CHOP * zr[k] * N, i0 = Math.floor(px), j0 = Math.floor(pz), fx = px - i0, fz = pz - j0;
                for (let b = 0; b < 2; b++)
                    for (let a = 0; a < 2; a++) {
                        const w = (a ? fx : 1 - fx) * (b ? fz : 1 - fz), t = wrap(j0 + b) * N + wrap(i0 + a);
                        sum[t] += hr[k] * w;
                        fold[t] += foam * w;
                        weight[t] += w;
                    }
            }
        for (let k = 0; k < NN; k++) {
            if (weight[k] > 1e-3) {
                chopped[k] = sum[k] / weight[k];
                fold[k] /= weight[k];
            }
            else {
                chopped[k] = hr[k];
                fold[k] = 0;
            }
        }
        for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
                const k = j * N + i, o = (s * NN + k) * 4;
                const sx = ((chopped[j * N + wrap(i + 1)] - chopped[j * N + wrap(i - 1)]) * N) / 2, sz = ((chopped[wrap(j + 1) * N + i] - chopped[wrap(j - 1) * N + i]) * N) / 2;
                data[o] = Math.min(255, Math.max(0, Math.round((0.5 + chopped[k] / (2 * heightRange)) * 255)));
                data[o + 1] = Math.min(255, Math.max(0, Math.round((0.5 + sx / (2 * SLOPE_RANGE)) * 255)));
                data[o + 2] = Math.min(255, Math.max(0, Math.round((0.5 + sz / (2 * SLOPE_RANGE)) * 255)));
                data[o + 3] = Math.round(fold[k] * 255);
            }
    }
    const texture = new THREE.Data3DTexture(data, N, N, T);
    texture.format = THREE.RGBAFormat;
    texture.type = THREE.UnsignedByteType;
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { texture, range: new THREE.Vector3(heightRange, SLOPE_RANGE, OMEGA0 / (2 * Math.PI)) };
}
function hash2(i, j, seed) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1013904223)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const cell = { near: 0, next: 0 };
/** Distance to the nearest and second-nearest of a scatter of points, `p` to the tile's side, that repeats at the tile's edge. */
function cells(x, y, p, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let f1 = 9, f2 = 9;
    for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
            const i = xi + a, j = yi + b, wi = ((i % p) + p) % p, wj = ((j % p) + p) % p, dx = i + hash2(wi, wj, seed) - x, dy = j + hash2(wi, wj, seed + 7) - y, d = dx * dx + dy * dy;
            if (d < f1) {
                f2 = f1;
                f1 = d;
            }
            else if (d < f2)
                f2 = d;
        }
    cell.near = Math.sqrt(f1);
    cell.next = Math.sqrt(f2);
}
function value(x, y, p, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p;
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}
/**
 * Foam, 512 pixels square, repeating. Red is the walls between large and small bubbles, which is what a sheet of foam
 * looks like as it thins. Green is a soft cloud, used to decide where foam goes first as it fades. Blue is loose single
 * bubbles. Alpha is the same walls pulled out into streaks, for water running back down a beach.
 */
export function buildFoam(anisotropy) {
    const S = 512, data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const u = (x + 0.5) / S, v = (y + 0.5) / S, o = (y * S + x) * 4;
            let cloud = 0, norm = 0, a = 0.5, p = 5;
            for (let k = 0; k < 5; k++) {
                cloud += value(u * p, v * p, p, 40 + k) * a;
                norm += a;
                a *= 0.5;
                p *= 2;
            }
            cloud /= norm;
            // The scatter is pushed about by the cloud, so bubbles are not all one shape.
            const wu = u + (cloud - 0.5) * 0.035, wv = v + (value(u * 9, v * 9, 9, 77) - 0.5) * 0.035;
            cells(wu * 11, wv * 11, 11, 1);
            const big = 1 - smooth(0.0, 0.13, cell.next - cell.near);
            cells(wu * 31, wv * 31, 31, 2);
            const small = 1 - smooth(0.0, 0.16, cell.next - cell.near), dot = smooth(0.34, 0.12, cell.near);
            cells(wu * 17, wv * 6, 17, 5);
            const streak = 1 - smooth(0.0, 0.14, cell.next - cell.near);
            data[o] = Math.min(255, Math.max(big, small * 0.8) * (0.7 + 0.3 * cloud) * 255);
            data[o + 1] = cloud * 255;
            data[o + 2] = dot * (0.5 + 0.5 * hash2(x >> 3, y >> 3, 9)) * 255;
            data[o + 3] = streak * 255;
        }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
}
const LAYERS = [[89, -19], [31, -8], [11.3, -27], [3.7, -3], [1.3, -34], [0.47, -14]];
const f3 = (v) => v.toFixed(4);
/**
 * Declares `tWaves`, `tFoam`, `uWave` and
 * `vec4 waveLayer(vec2 xz, float t, int which)`: one layer of wind waves, as its height in metres, its slope east and south,
 * and how near it is to breaking. Layers run from 0, the largest, to 5.
 */
export const OCEAN_GLSL = /* glsl */ `
uniform highp sampler3D tWaves;
uniform sampler2D tFoam;
uniform vec3 uWave;
const int WAVE_LAYERS = ${LAYERS.length};
const float WAVE_SIDE[${LAYERS.length}] = float[](${LAYERS.map((l) => f3(l[0])).join(', ')});
const vec2 WAVE_TURN[${LAYERS.length}] = vec2[](${LAYERS.map((l) => `vec2(${f3(Math.cos((l[1] * Math.PI) / 180))}, ${f3(Math.sin((l[1] * Math.PI) / 180))})`).join(', ')});
vec4 waveLayer(vec2 xz, float t, int which) {
  float side = WAVE_SIDE[which]; vec2 turn = WAVE_TURN[which];
  vec4 w = textureLod(tWaves, vec3(vec2(turn.x * xz.x - turn.y * xz.y, turn.y * xz.x + turn.x * xz.y) / side + float(which) * 0.37, t * sqrt(9.81 / side) * uWave.z), 0.0);
  vec2 s = (w.gb * 2.0 - 1.0) * uWave.y;
  return vec4((w.r * 2.0 - 1.0) * uWave.x * side, turn.x * s.x + turn.y * s.y, turn.x * s.y - turn.y * s.x, w.a);
}
`;
