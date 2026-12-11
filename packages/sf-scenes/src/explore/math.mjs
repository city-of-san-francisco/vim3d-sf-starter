/** Small numeric helpers shared by the world, the models and the game rules. */
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const remap = (v, a, b, c, d) => lerp(c, d, invLerp(a, b, v));
export function smoothstep(a, b, v) {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
}
/** Frame-rate independent approach of `current` to `target`; `rate` is per second. */
export const damp = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));
/** Shortest signed difference from angle `a` to angle `b`, in (-PI, PI]. */
export function angleDelta(a, b) {
    let d = (b - a) % TAU;
    if (d > Math.PI)
        d -= TAU;
    if (d <= -Math.PI)
        d += TAU;
    return d;
}
export const dampAngle = (current, target, rate, dt) => current + angleDelta(current, target) * (1 - Math.exp(-rate * dt));
/** Seeded generator. Everything placed in the world uses one, so the city is the same every visit. */
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function hash2(x, y) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hash3(x, y, z) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Smooth value noise in [0, 1]. */
export function noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = fade(x - xi), v = fade(y - yi);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
    const n = (i, j, k) => hash3(xi + i, yi + j, zi + k);
    const x00 = lerp(n(0, 0, 0), n(1, 0, 0), u), x10 = lerp(n(0, 1, 0), n(1, 1, 0), u);
    const x01 = lerp(n(0, 0, 1), n(1, 0, 1), u), x11 = lerp(n(0, 1, 1), n(1, 1, 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
/** Fractal noise in roughly [0, 1]. */
export function fbm2(x, y, octaves = 4, gain = 0.5) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let i = 0; i < octaves; i++) {
        sum += noise2(x, y) * amp;
        norm += amp;
        amp *= gain;
        x = x * 2.03 + 17.1;
        y = y * 2.03 - 9.7;
    }
    return sum / norm;
}
/** Signed distance to a closed polygon given as [x0, z0, x1, z1, ...]; negative inside. */
export function polygonDistance(poly, x, z) {
    const n = poly.length / 2;
    let best = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[j * 2], bz = poly[j * 2 + 1];
        const ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
        const t = clamp01((px * ex + pz * ez) / (ex * ex + ez * ez));
        const dx = px - ex * t, dz = pz - ez * t, d = dx * dx + dz * dz;
        if (d < best)
            best = d;
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
            inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
}
/** Distance from a point to the segment a-b, in the ground plane. */
export function segmentDistance(x, z, ax, az, bx, bz) {
    const ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
    const t = clamp01((px * ex + pz * ez) / (ex * ex + ez * ez || 1));
    return Math.hypot(px - ex * t, pz - ez * t);
}
export const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];
export const rand = (a, b) => a + Math.random() * (b - a);
