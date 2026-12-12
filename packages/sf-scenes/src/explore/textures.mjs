/**
 * Ground materials, made at start-up. There are no image files in the game.
 *
 * Each layer is one 4 m tile that repeats: colour with a height in alpha, and a second
 * texture holding the slope of that height, a roughness and a cavity shade. The ground
 * shader blends layers by the baked masks and uses the heights to keep the seams ragged.
 */
import * as THREE from 'three';
import { clamp01, lerp, smoothstep } from './math.mjs';
export const GROUND_TILE = 4;
export const LAYERS = ['grass', 'dirt', 'rock', 'sand', 'asphalt', 'concrete', 'planks'];
const SIZE = 512;
// A lattice of random numbers that wraps, so every noise built on it tiles.
const LATTICE = 64;
const table = new Float32Array(LATTICE * LATTICE * 8);
{
    let a = 0x9e3779b9;
    for (let i = 0; i < table.length; i++) {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        table[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
}
/** Value noise with `period` cells across the tile. u and v run 0 to 1. */
function tile(u, v, period, seed = 0) {
    const x = u * period, y = v * period, xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => table[(((j % period) + period) % period % LATTICE) * LATTICE + ((((i % period) + period) % period) % LATTICE) + (seed & 7) * LATTICE * LATTICE];
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(u, v, period, octaves, seed = 0) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let i = 0; i < octaves; i++) {
        sum += tile(u, v, period, seed + i) * amp;
        norm += amp;
        amp *= 0.5;
        period *= 2;
    }
    return sum / norm;
}
const tint = (o, a, b, t) => { o.r = lerp(a[0], b[0], t); o.g = lerp(a[1], b[1], t); o.b = lerp(a[2], b[2], t); };
const PAINT = {
    grass(u, v, o) {
        const clump = fbm(u, v, 6, 3, 1), blade = tile(u * 1.0, v, 180, 2) * 0.6 + tile(u, v, 96, 3) * 0.4, patch = fbm(u, v, 3, 2, 4);
        tint(o, [0.2, 0.36, 0.11], [0.42, 0.6, 0.2], clamp01(clump * 0.75 + blade * 0.45 - 0.08));
        const dry = smoothstep(0.62, 0.8, patch) * 0.3;
        o.r += dry * 0.16;
        o.g += dry * 0.06;
        o.h = clump * 0.45 + blade * 0.55;
        o.rough = 0.86;
    },
    dirt(u, v, o) {
        const n = fbm(u, v, 5, 4, 1), speck = tile(u, v, 150, 2), twig = smoothstep(0.78, 0.9, tile(u * 1.0, v, 60, 3)) * smoothstep(0.5, 0.7, tile(u, v, 9, 5));
        tint(o, [0.25, 0.18, 0.12], [0.46, 0.36, 0.25], clamp01(n * 0.85 + speck * 0.25));
        o.r += twig * 0.14;
        o.g += twig * 0.1;
        o.b += twig * 0.03;
        o.h = n * 0.6 + speck * 0.3 + twig * 0.2;
        o.rough = 0.93;
    },
    rock(u, v, o) {
        const big = fbm(u, v, 4, 4, 2), ridge = 1 - Math.abs(fbm(u, v, 7, 4, 5) * 2 - 1), strata = tile(u * 0.2, v, 22, 3);
        const crack = smoothstep(0.9, 0.985, ridge);
        tint(o, [0.3, 0.27, 0.24], [0.6, 0.56, 0.5], clamp01(big * 0.7 + strata * 0.35 - crack * 0.5));
        o.h = clamp01(big * 0.7 + strata * 0.25 - crack * 0.6);
        o.rough = 0.82;
    },
    sand(u, v, o) {
        // Sand a few metres square is mostly grain, soft hollows where feet have been, and only a trace of wind ripple. Ripples
        // ruled across the tile show as stripes from any distance.
        const ripple = Math.sin((v * 26 + fbm(u, v, 3, 3, 1) * 5.5 + tile(u, v, 9, 4) * 1.5) * Math.PI * 2) * 0.5 + 0.5, grain = tile(u, v, 256, 2) * 0.6 + tile(u, v, 110, 6) * 0.4, n = fbm(u, v, 4, 4, 3), dimple = smoothstep(0.6, 0.8, fbm(u, v, 14, 2, 7));
        tint(o, [0.7, 0.61, 0.44], [0.9, 0.82, 0.64], clamp01(n * 0.55 + ripple * 0.08 + grain * 0.32 - dimple * 0.12));
        o.h = clamp01(ripple * 0.14 + grain * 0.4 + n * 0.34 - dimple * 0.22);
        o.rough = 0.9;
    },
    asphalt(u, v, o) {
        const stone = tile(u, v, 256, 1), mid = tile(u, v, 90, 2), patch = fbm(u, v, 3, 3, 3), ridge = 1 - Math.abs(fbm(u, v, 5, 3, 6) * 2 - 1);
        const crack = smoothstep(0.965, 0.995, ridge) * smoothstep(0.45, 0.7, patch);
        const k = clamp01(0.3 + stone * 0.42 + mid * 0.22 + (patch - 0.5) * 0.3 - crack * 0.6);
        tint(o, [0.25, 0.25, 0.262], [0.47, 0.47, 0.48], k);
        o.h = clamp01(stone * 0.55 + mid * 0.3 - crack);
        o.rough = 0.8 + stone * 0.12;
    },
    concrete(u, v, o) {
        // Four slabs to the tile, with a tooled joint between them.
        const su = (u * 2) % 1, sv = (v * 2) % 1, joint = Math.min(Math.min(su, 1 - su), Math.min(sv, 1 - sv)) * 2, groove = 1 - smoothstep(0.0, 0.018, joint);
        const slab = table[(Math.floor(u * 2) + Math.floor(v * 2) * 2) * 17 + 5], speck = tile(u, v, 240, 1), stain = fbm(u, v, 4, 4, 2);
        const k = clamp01(0.42 + slab * 0.2 + speck * 0.16 + (stain - 0.5) * 0.4 - groove * 0.55);
        tint(o, [0.36, 0.355, 0.34], [0.78, 0.765, 0.73], k);
        o.h = clamp01(0.7 + speck * 0.18 - groove * 0.9);
        o.rough = 0.78;
    },
    planks(u, v, o) {
        const boards = 16, bi = Math.floor(u * boards), bu = u * boards - bi, gap = 1 - smoothstep(0.0, 0.07, Math.min(bu, 1 - bu));
        const tone = table[bi * 13 + 3], shift = table[bi * 7 + 1];
        const grain = tile(u * 1.0, v + shift, 8, 2) * 0.5 + tile(u * 3.0, v * 0.25 + shift, 96, 3) * 0.5;
        const end = 1 - smoothstep(0.0, 0.004, Math.abs(((v + shift) % 1) - 0.5));
        const nail = smoothstep(0.022, 0.012, Math.hypot(bu - 0.5, (((v + shift) * 8) % 1) - 0.5) * 0.25 + Math.abs(bu - 0.5) * 0.02) * 0;
        const k = clamp01(0.25 + tone * 0.4 + grain * 0.35 - gap * 0.8 - end * 0.5);
        tint(o, [0.2, 0.14, 0.09], [0.62, 0.49, 0.34], k);
        const grey = 0.35 + tone * 0.2;
        o.r = lerp(o.r, k * 0.55, grey * 0.45);
        o.g = lerp(o.g, k * 0.53, grey * 0.45);
        o.b = lerp(o.b, k * 0.5, grey * 0.45);
        o.h = clamp01(0.75 + grain * 0.15 - gap - end * 0.6 + nail);
        o.rough = 0.84;
    },
};
const srgb = (v) => Math.round(clamp01(v) * 255);
export function buildGroundTextures(anisotropy) {
    const n = LAYERS.length, px = SIZE * SIZE;
    const albedo = new Uint8Array(px * 4 * n), detail = new Uint8Array(px * 4 * n), height = new Float32Array(px), rough = new Float32Array(px);
    const o = { r: 0, g: 0, b: 0, h: 0, rough: 0 };
    LAYERS.forEach((name, layer) => {
        const paint = PAINT[name], base = layer * px * 4;
        for (let y = 0; y < SIZE; y++)
            for (let x = 0; x < SIZE; x++) {
                paint((x + 0.5) / SIZE, (y + 0.5) / SIZE, o);
                const k = y * SIZE + x, a = base + k * 4;
                albedo[a] = srgb(o.r);
                albedo[a + 1] = srgb(o.g);
                albedo[a + 2] = srgb(o.b);
                albedo[a + 3] = Math.round(clamp01(o.h) * 255);
                height[k] = o.h;
                rough[k] = o.rough;
            }
        // Slope of the height, wrapped at the edges so the tile still repeats.
        const relief = name === 'planks' || name === 'concrete' ? 2.4 : name === 'rock' ? 3.2 : 1.8;
        for (let y = 0; y < SIZE; y++)
            for (let x = 0; x < SIZE; x++) {
                const xm = (x + SIZE - 1) % SIZE, xp = (x + 1) % SIZE, ym = (y + SIZE - 1) % SIZE, yp = (y + 1) % SIZE, k = y * SIZE + x, a = base + k * 4;
                const dx = (height[y * SIZE + xp] - height[y * SIZE + xm]) * relief, dy = (height[yp * SIZE + x] - height[ym * SIZE + x]) * relief;
                detail[a] = Math.round(clamp01(0.5 - dx) * 255);
                detail[a + 1] = Math.round(clamp01(0.5 - dy) * 255);
                detail[a + 2] = Math.round(clamp01(rough[k]) * 255);
                detail[a + 3] = Math.round(clamp01(0.55 + height[k] * 0.45) * 255);
            }
    });
    const make = (data, colour) => {
        const t = new THREE.DataArrayTexture(data, SIZE, SIZE, n);
        t.format = THREE.RGBAFormat;
        t.type = THREE.UnsignedByteType;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = anisotropy;
        if (colour)
            t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        return t;
    };
    return { albedo: make(albedo, true), detail: make(detail, false) };
}
