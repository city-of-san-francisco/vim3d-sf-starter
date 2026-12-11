/**
 * Swell: the long waves that cross the Pacific and break on the city's western shore.
 *
 * Swell is not weather the way wind waves are. It arrives from one direction as long even
 * lines, and what happens to it is decided by the sea bed. A wave moves slower in shallow
 * water, so a line of swell bends toward the shore, wraps round a headland, and comes in
 * nearly square to any beach. As the water shoals the wave grows taller and steeper, and
 * when it is about as tall as the water is deep, it breaks.
 *
 * All of that is worked out here once, from the surveyed sea bed, and kept as a texture.
 * For every point of the sea it holds when a wave that crossed the western edge of the map
 * at time zero gets there, which way it is heading by then, and how much of it arrives.
 *
 *  - The arrival time comes from letting a front spread across the map at the speed the
 *    depth allows at each point. The fronts of that spreading are the crests.
 *  - How much arrives comes from spreading a second front at one speed everywhere. Where
 *    that front had to go round land, the difference from a straight line is how far the
 *    swell had to bend, and it loses strength with every metre of that. Past the Golden
 *    Gate it is cut off by rule. The ocean beaches get all of it, Fort Point a third, and
 *    the bay none.
 *
 * The shader (`SURF_GLSL`) turns those into a moving surface: a train of waves, each its
 * own size, that peaks and leans forward as it shoals, breaks into foam where the depth
 * says it must, and runs up the sand.
 */
import * as THREE from 'three';
const GRID = 1024, BIG = 1e9;
/** Seconds between crests. Out at sea that makes a wave 206 m long, moving at 18 m/s. */
export const PERIOD = 11.5;
const OMEGA = (2 * Math.PI) / PERIOD, K0 = (OMEGA * OMEGA) / 9.81, C0 = OMEGA / K0;
/** The swell's heading out at sea: 15 degrees south of east, which is to say it comes from the west-north-west. */
const HEADING = [Math.cos((15 * Math.PI) / 180), Math.sin((15 * Math.PI) / 180)];
/** How high up a beach the water is followed, in metres above the sea, and how fast it runs there. */
const BEACH = 3.5, RUN = 2.4;
/** Metres of bending that cut the swell to about a third. */
const SHADOW = 380;
/**
 * Past the Golden Gate the swell is cut off by rule. A straight line from the open sea runs clean through the strait, so
 * the bending measure lets the swell into the bay whole, and I have no model of how it spreads and dies once inside. It
 * starts to fall 600 m outside the bridge and loses two thirds of itself every 700 m after that, which leaves Fort Point a
 * wave and the bay flat.
 */
const FADE = 700;
/** How fast a wave of this period moves over water `depth` metres deep. */
const speed = (depth) => C0 * Math.sqrt(Math.tanh(K0 * Math.max(depth, 0.35)));
/**
 * Spreads a front across the grid from the cells already given a time. `slow` is seconds per metre at each cell, 0 where
 * nothing passes. This is the fast sweeping method: the grid is swept from each of its four corners in turn, each cell
 * taking the earliest time its neighbours allow, until a round of sweeps changes nothing.
 */
function spread(time, slow, fixed, CELL) {
    for (let round = 0; round < 14; round++) {
        let changed = 0;
        for (let corner = 0; corner < 4; corner++) {
            const di = corner & 1 ? -1 : 1, dj = corner & 2 ? -1 : 1;
            for (let jj = 0, j = dj > 0 ? 0 : GRID - 1; jj < GRID; jj++, j += dj)
                for (let ii = 0, i = di > 0 ? 0 : GRID - 1; ii < GRID; ii++, i += di) {
                    const k = j * GRID + i, s = slow[k];
                    if (s === 0 || fixed[k] === 1)
                        continue;
                    const l = i > 0 ? time[k - 1] : BIG, r = i < GRID - 1 ? time[k + 1] : BIG, u = j > 0 ? time[k - GRID] : BIG, d = j < GRID - 1 ? time[k + GRID] : BIG;
                    const a = l < r ? l : r, b = u < d ? u : d;
                    if (a >= BIG && b >= BIG)
                        continue;
                    const f = s * CELL, gap = a - b;
                    const t = gap >= f || gap <= -f ? (a < b ? a : b) + f : (a + b + Math.sqrt(2 * f * f - gap * gap)) / 2;
                    if (t < time[k] - 1e-4) {
                        time[k] = t;
                        changed++;
                    }
                }
        }
        if (!changed)
            break;
    }
}
export class Surf {
    uniforms;
    field;
    /**
     * `heights` is the sea bed and the land, metres above sea level, `n` by `n` over the world square; `gateX` is the
     * scene x of the Golden Gate, past which the swell is cut off.
     */
    constructor({ heights, n, side, centre, gateX }) {
        const half = THREE.DataUtils.toHalfFloat, h = heights, N = n, CELL = side / GRID, HALF = side / 2, GATE = gateX - centre[0] - 600;
        this.grid = { CELL, HALF, centre };
        // The sea bed, and the land, as the shader reads them: metres above sea level.
        const bed = new Uint16Array(N * N);
        for (let k = 0; k < bed.length; k++) {
            const v = h[k];
            bed[k] = half(v < -60 ? -60 : v > 30 ? 30 : v);
        }
        const bedTexture = new THREE.DataTexture(bed, N, N, THREE.RedFormat, THREE.HalfFloatType);
        bedTexture.minFilter = bedTexture.magFilter = THREE.LinearFilter;
        bedTexture.needsUpdate = true;
        // Three fronts from the western edge: one at the speed the depth allows, one at the speed of deep water that still has
        // to go round the land, and one with no land at all, which is what the other two are measured against.
        const real = new Float32Array(GRID * GRID).fill(BIG), bent = new Float32Array(GRID * GRID).fill(BIG), straight = new Float32Array(GRID * GRID).fill(BIG);
        const slowReal = new Float32Array(GRID * GRID), slowBent = new Float32Array(GRID * GRID), slowStraight = new Float32Array(GRID * GRID).fill(1 / C0), fixed = new Uint8Array(GRID * GRID), depth = new Float32Array(GRID * GRID);
        for (let j = 0; j < GRID; j++)
            for (let i = 0; i < GRID; i++) {
                const k = j * GRID + i, y = h[Math.round(((j + 0.5) * (N - 1)) / GRID) * N + Math.round(((i + 0.5) * (N - 1)) / GRID)];
                depth[k] = -y;
                if (y < 0) {
                    slowReal[k] = 1 / speed(-y);
                    slowBent[k] = 1 / C0;
                }
                else if (y <= BEACH) {
                    slowReal[k] = 1 / RUN;
                    slowBent[k] = 1 / C0;
                }
            }
        // A city on a river or a harbour has no swell: nothing sets out from the edge, and every share of it comes out nought.
        {
            for (let j = 0; j < GRID; j++) {
                const k = j * GRID, t = ((CELL / 2) * HEADING[0] + (j + 0.5) * CELL * HEADING[1]) / C0;
                straight[k] = t;
                fixed[k] = 1;
                if (depth[k] > 0) {
                    real[k] = t;
                    bent[k] = t;
                }
            }
            spread(straight, slowStraight, fixed, CELL);
            spread(bent, slowBent, fixed, CELL);
            spread(real, slowReal, fixed, CELL);
        }
        // What the shader needs at each cell: how late the wave is against a straight run in deep water, which way it is
        // heading, and how much of it is left.
        const field = this.field = new Float32Array(GRID * GRID * 4), data = new Uint16Array(GRID * GRID * 4);
        for (let j = 0; j < GRID; j++)
            for (let i = 0; i < GRID; i++) {
                const k = j * GRID + i, o = k * 4, t = real[k];
                let late = 0, dx = HEADING[0], dz = HEADING[1], left = 0;
                if (t < BIG && bent[k] < BIG) {
                    late = Math.min(t - ((i + 0.5) * CELL * HEADING[0] + (j + 0.5) * CELL * HEADING[1]) / C0, 900);
                    left = Math.exp(-Math.max(0, (bent[k] - straight[k]) * C0) / SHADOW - Math.max(0, (i + 0.5) * CELL - HALF - GATE) / FADE);
                    // The heading is the way the arrival time climbs fastest.
                    const l = i > 0 && real[k - 1] < BIG ? real[k - 1] : t, r = i < GRID - 1 && real[k + 1] < BIG ? real[k + 1] : t, u = j > 0 && real[k - GRID] < BIG ? real[k - GRID] : t, d = j < GRID - 1 && real[k + GRID] < BIG ? real[k + GRID] : t;
                    const gx = r - l, gz = d - u, len = Math.hypot(gx, gz);
                    if (len > 1e-6) {
                        dx = gx / len;
                        dz = gz / len;
                    }
                }
                field[o] = late;
                field[o + 1] = dx;
                field[o + 2] = dz;
                field[o + 3] = left;
            }
        // Headings turn sharply from one cell to the next where fronts meet behind an island. A pass of smoothing keeps the shader's slopes from jumping there.
        const smoothed = new Float32Array(field);
        for (let j = 1; j < GRID - 1; j++)
            for (let i = 1; i < GRID - 1; i++) {
                const o = (j * GRID + i) * 4;
                for (let c = 1; c <= 3; c++)
                    smoothed[o + c] = (field[o + c] * 4 + field[o - 4 + c] + field[o + 4 + c] + field[o - GRID * 4 + c] + field[o + GRID * 4 + c]) / 8;
                const len = Math.hypot(smoothed[o + 1], smoothed[o + 2]) || 1;
                smoothed[o + 1] /= len;
                smoothed[o + 2] /= len;
            }
        field.set(smoothed);
        for (let k = 0; k < field.length; k++)
            data[k] = half(field[k]);
        const swell = new THREE.DataTexture(data, GRID, GRID, THREE.RGBAFormat, THREE.HalfFloatType);
        swell.minFilter = swell.magFilter = THREE.LinearFilter;
        swell.needsUpdate = true;
        /** The first number is the height from still water to crest of the largest swell out at sea, in metres. */
        this.uniforms = { tBed: { value: bedTexture }, tSwell: { value: swell }, uSwell: { value: new THREE.Vector2(1.8, 0) }, uBedSize: { value: N } };
    }
    /** At a point: seconds a wave is late, its heading east and south, and how much of it is left, 0 to 1. For tests and for the game. */
    at(x, z) {
        const { CELL, HALF, centre } = this.grid, i = Math.min(GRID - 1, Math.max(0, Math.floor((x - centre[0] + HALF) / CELL))), j = Math.min(GRID - 1, Math.max(0, Math.floor((z - centre[1] + HALF) / CELL))), o = (j * GRID + i) * 4, f = this.field;
        return [f[o], f[o + 1], f[o + 2], f[o + 3]];
    }
}
const f = (v) => v.toFixed(5);
/**
 * Declares `tBed`, `tSwell`, `uSwell`, `float bedAt(vec2 xz)`, `Swell swellAt(vec2 xz, float t, float along)` and
 * `vec3 swashAt(vec3 p, float t, float along)`. Needs `tNoise` from the sky. `along` is a number between 0 and 1 that
 * changes slowly along the coast; it makes one stretch of a wave larger than the next.
 */
export const SURF_GLSL = /* glsl */ `
uniform sampler2D tBed;
uniform sampler2D tSwell;
uniform vec2 uSwell;
uniform float uBedSize;
const float SW_PERIOD = ${f(PERIOD)}, SW_OMEGA = ${f(OMEGA)}, SW_K0 = ${f(K0)}, SW_C0 = ${f(C0)};
const vec2 SW_HEADING = vec2(${f(HEADING[0])}, ${f(HEADING[1])});
/** Height of the sea bed, or of the land, above sea level. Beyond the map the sea is deep. */
float bedAt(vec2 xz) {
  vec2 g = worldUv(xz);
  if (g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0) return -30.0;
  return textureLod(tBed, (g * (uBedSize - 1.0) + 0.5) / uBedSize, 0.0).r;
}
/**
 * How large wave number n is at a place \`line\` metres along its crest, as a share of the largest. Waves come in sets, no two
 * are alike, and no wave is the same height from one end to the other: it peaks in one place and that is where it breaks first.
 */
float swellSize(float n, float along, float line) {
  float set = 0.66 + 0.26 * sin(n * 0.9 + along * 6.0) + 0.26 * (fract(sin(n * 12.9898) * 43758.5453) - 0.5);
  return clamp(set * (0.8 + 0.34 * sin(line * 0.043 + n * 2.3) * sin(line * 0.019 - n * 1.1) + 0.1 * sin(line * 0.11 + n * 5.7)), 0.25, 1.0);
}

struct Swell {
  float h;        // height of the surface above still water, metres
  vec2 slope;     // its slope east and south
  float foam;     // how much of the surface here is foam, 0 to 1
  float face;     // 1 on the steep front of a wave about to break
  float broke;    // 0 for a whole wave, 1 for one that has broken
  float depth;    // still-water depth here
  float reach;    // how much of the ocean's swell gets here, 0 to 1
  float part;     // how far through the wave this point is: 0 at a crest, a half in the trough behind it
  vec2 count;     // how the count of waves changes per metre east and south; its length is one over the distance between crests
  float pitch;    // how far the wave is pitching forward: 0 for a swell or a spent wave, 1 at the moment it breaks
  float tall;     // the wave's height here, trough to crest
};
Swell swellAt(vec2 xz, float t, float along) {
  Swell s = Swell(0.0, vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0);
  vec4 f = textureLod(tSwell, clamp(worldUv(xz), 0.0, 1.0), 0.0);
  float d = max(-bedAt(xz), 0.0), amp = f.a * uSwell.x;
  s.depth = d; s.reach = f.a;
  if (amp < 0.02 || d <= 0.0) return s;
  // Which wave this is, and how far through it: 0 at its crest, a half in the trough behind it.
  // A crest is not a ruled line: it runs a little ahead in one place and behind in another.
  float line = dot(xz, vec2(-SW_HEADING.y, SW_HEADING.x));
  float u = (t - dot(xz - uWorld.xy + 0.5 * uWorld.z, SW_HEADING) / SW_C0 - f.r) / SW_PERIOD + 0.07 * sin(line * 0.012 + along * 9.0) + 0.03 * sin(line * 0.047), n = floor(u), fr = u - n;
  float last = swellSize(n, along, line), size = mix(last, swellSize(n + 1.0, along, line), smoothstep(0.25, 0.75, fr));
  // Shoaling: the wave grows as the fourth root of the depth it has lost, until it is as tall as the water allows.
  float grow = clamp(pow(12.0 / max(d, 0.3), 0.25), 0.9, 1.9), limit = 0.78 * d;
  float H = 2.0 * amp * size * grow, steep = clamp(H / max(limit, 0.04), 0.0, 1.6);
  float broke = smoothstep(0.85, 1.1, steep), tall = min(H, limit * mix(1.0, 0.72, broke)), shallow = smoothstep(0.15, 1.0, steep);
  // Its shape. Out at sea a swell is nearly a sine. In shallow water the crest narrows and peaks, the trough flattens,
  // and the front steepens while the back stretches out.
  float th = (fr - floor(fr + 0.5)) * 6.2831853, peak = mix(1.3, 12.0, shallow * shallow), lean = mix(0.82 * shallow, 0.92, broke);
  float w = th - lean * (1.0 - cos(th)), c = 0.5 + 0.5 * cos(w), pw = pow(c, peak - 1.0);
  s.h = 0.5 * tall * (2.0 * pw * c - mix(1.0, 0.5, shallow));
  float run = SW_C0 * sqrt(tanh(SW_K0 * max(d, 0.35)));
  s.part = fr; s.count = -f.gb / (run * SW_PERIOD);
  // A wave pitches forward as it comes up to the depth that breaks it, and has fallen by the time it is well past.
  s.pitch = smoothstep(0.7, 1.0, steep) * (1.0 - smoothstep(1.12, 1.42, steep)); s.tall = tall;
  s.slope = f.gb * (0.5 * tall * peak * pw * sin(w) * (1.0 - lean * sin(th)) * SW_OMEGA / run);
  // Foam: on the lip as it starts to break, down the whole front once it has, and left behind on the water for a few seconds after.
  float lip = smoothstep(-0.45, -0.05, w) * (1.0 - smoothstep(0.05, 0.4, w)), front = smoothstep(-2.2, -0.2, w) * (1.0 - smoothstep(0.15, 0.7, w));
  float wake = smoothstep(0.85, 1.1, clamp(2.0 * amp * last * grow / max(limit, 0.04), 0.0, 1.6)) * exp(-fr * SW_PERIOD / 2.8);
  s.foam = max(broke * mix(lip, front, broke), wake * 0.85);
  s.face = smoothstep(-1.5, -0.35, w) * (1.0 - smoothstep(-0.35, 0.15, w)) * shallow;
  s.broke = broke;
  // A second, shorter swell rides on the first. It keeps the sea from looking like a row of identical waves.
  float w2 = 6.2831853 * ((t - dot(xz - uWorld.xy + 0.5 * uWorld.z, SW_HEADING) / SW_C0 - f.r) / (SW_PERIOD * 0.63) + 0.37), tall2 = min(0.62 * amp * grow, 0.45 * d);
  s.h += 0.5 * tall2 * cos(w2);
  s.slope += f.gb * (0.5 * tall2 * sin(w2) * SW_OMEGA / (0.63 * run));
  return s;
}
/**
 * The beach above the still-water line. Returns how much of a point is under the sheet of water a broken wave sends up
 * the sand, how near it is to that sheet's leading edge, and how wet the sand still is from the waves before.
 */
vec3 swashAt(vec3 p, float t, float along) {
  vec4 f = textureLod(tSwell, clamp(worldUv(p.xz), 0.0, 1.0), 0.0);
  float amp = f.a * uSwell.x;
  if (amp < 0.03) return vec3(0.0);
  float line = dot(p.xz, vec2(-SW_HEADING.y, SW_HEADING.x));
  float u = (t - dot(p.xz - uWorld.xy + 0.5 * uWorld.z, SW_HEADING) / SW_C0 - f.r) / SW_PERIOD + 0.07 * sin(line * 0.012 + along * 9.0) + 0.03 * sin(line * 0.047), n = floor(u), fr = u - n;
  // The wave runs up fast and drains back slowly, and is gone before the next one lands.
  float rise = fr < 0.2 ? sin(1.5708 * fr / 0.2) : pow(max(cos(1.5708 * (fr - 0.2) / 0.62), 0.0), 1.4);
  float most = 1.25 * amp, over = most * swellSize(n, along, line) * rise - p.y;
  float under = smoothstep(0.0, 0.05, over);
  return vec3(under, under * (1.0 - smoothstep(0.0, 0.16, over)), 1.0 - smoothstep(most * 0.7, most * 1.05, p.y));
}
`;
