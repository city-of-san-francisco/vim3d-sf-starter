/**
 * Four kinds of San Francisco row house. Each is one small mesh, drawn tens of thousands
 * of times: once on every real house lot in the city, turned to face its street, stretched
 * to the lot's true width, depth and height, and tinted its own paint. Windows and doors
 * are painted on one shared sheet.
 */
import * as THREE from 'three';
import { Kit } from './kit.mjs';
import { LAMP_GLSL } from './lamps.mjs';
import { WORLD_GLSL } from './world-map.mjs';
const SHEET = 512;
/** Rectangles of the sheet, in pixels from the top left: x, y, width, height. */
const AT = { white: [8, 8, 32, 32], sash: [64, 0, 128, 192], door: [192, 0, 96, 192], garage: [288, 0, 224, 160], arch: [64, 200, 128, 184], shop: [200, 200, 304, 150], round: [0, 64, 60, 60] };
const uvOf = ([x, y, w, h]) => [(x + 1) / SHEET, 1 - (y + h - 1) / SHEET, (x + w - 1) / SHEET, 1 - (y + 1) / SHEET];
export function paintSheet() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = SHEET;
    const c = cv.getContext('2d'), frame = '#f3eee2';
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, SHEET, SHEET);
    const glass = (x, y, w, h) => {
        const g = c.createLinearGradient(x, y, x + w * 0.4, y + h);
        g.addColorStop(0, '#3d556e');
        g.addColorStop(0.5, '#1a2636');
        g.addColorStop(1, '#2a3b50');
        c.fillStyle = g;
        c.fillRect(x, y, w, h);
        c.fillStyle = 'rgba(255,255,255,0.14)';
        c.beginPath();
        c.moveTo(x + w * 0.1, y + h);
        c.lineTo(x + w * 0.55, y);
        c.lineTo(x + w * 0.75, y);
        c.lineTo(x + w * 0.3, y + h);
        c.fill();
    };
    const pane = ([x, y, w, h], rail, curtain) => {
        c.fillStyle = frame;
        c.fillRect(x, y, w, h);
        c.fillStyle = '#c9c2b2';
        c.fillRect(x, y + h - 10, w, 10);
        const m = w * 0.12;
        glass(x + m, y + m, w - 2 * m, h - 2 * m - 6);
        if (curtain) {
            c.fillStyle = 'rgba(250,246,236,0.55)';
            c.beginPath();
            c.moveTo(x + m, y + m);
            c.lineTo(x + w * 0.46, y + m);
            c.quadraticCurveTo(x + w * 0.3, y + h * 0.3, x + m, y + h * 0.48);
            c.fill();
            c.beginPath();
            c.moveTo(x + w - m, y + m);
            c.lineTo(x + w * 0.54, y + m);
            c.quadraticCurveTo(x + w * 0.7, y + h * 0.3, x + w - m, y + h * 0.48);
            c.fill();
        }
        if (rail) {
            c.fillStyle = frame;
            c.fillRect(x + m, y + h * 0.47, w - 2 * m, h * 0.045);
        }
    };
    pane(AT.sash, true, true);
    {
        const [x, y, w, h] = AT.door;
        c.fillStyle = frame;
        c.fillRect(x, y, w, h);
        glass(x + 12, y + 10, w - 24, 34);
        c.fillStyle = '#6a2a22';
        c.fillRect(x + 12, y + 52, w - 24, h - 52);
        c.strokeStyle = '#4a1a14';
        c.lineWidth = 3;
        for (const [px, py] of [[20, 62], [52, 62], [20, 124], [52, 124]])
            c.strokeRect(x + px, y + py, 24, 52);
        c.fillStyle = '#e8c24a';
        c.beginPath();
        c.arc(x + w - 22, y + 120, 4, 0, 7);
        c.fill();
    }
    {
        const [x, y, w, h] = AT.garage;
        c.fillStyle = frame;
        c.fillRect(x, y, w, h);
        c.fillStyle = '#d9d2c2';
        c.fillRect(x + 10, y + 10, w - 20, h - 10);
        c.strokeStyle = '#b4ac9a';
        c.lineWidth = 2;
        for (let i = 0; i < 4; i++)
            for (let j = 0; j < 3; j++)
                c.strokeRect(x + 16 + i * 49, y + 16 + j * 46, 43, 40);
        c.fillStyle = '#16161a';
        c.fillRect(x + 10, y + h - 4, w - 20, 4);
    }
    {
        const [x, y, w, h] = AT.arch;
        c.fillStyle = '#ffffff';
        c.fillRect(x, y, w, h);
        c.save();
        c.beginPath();
        c.moveTo(x + 10, y + h);
        c.lineTo(x + 10, y + w * 0.5);
        c.arc(x + w / 2, y + w * 0.5, w / 2 - 10, Math.PI, 0);
        c.lineTo(x + w - 10, y + h);
        c.closePath();
        c.fillStyle = frame;
        c.fill();
        c.clip();
        glass(x + 20, y + 14, w - 40, h - 26);
        c.fillStyle = frame;
        c.fillRect(x + w / 2 - 3, y, 6, h);
        c.fillRect(x, y + h * 0.5, w, 5);
        c.restore();
    }
    {
        const [x, y, w, h] = AT.shop;
        c.fillStyle = frame;
        c.fillRect(x, y, w, h);
        glass(x + 10, y + 34, w - 20, h - 46);
        c.fillStyle = '#2a2a30';
        c.fillRect(x + 10, y + h - 14, w - 20, 14);
        for (let i = 0; i < 10; i++) {
            c.fillStyle = i % 2 ? '#f4f0e6' : '#b5412c';
            c.fillRect(x + (i * w) / 10, y, w / 10 + 1, 30);
        }
    }
    {
        const [x, y, w, h] = AT.round;
        c.fillStyle = '#ffffff';
        c.fillRect(x, y, w, h);
        c.fillStyle = frame;
        c.beginPath();
        c.arc(x + w / 2, y + h / 2, w / 2 - 2, 0, 7);
        c.fill();
        c.save();
        c.beginPath();
        c.arc(x + w / 2, y + h / 2, w / 2 - 9, 0, 7);
        c.clip();
        glass(x, y, w, h);
        c.restore();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}
const TRIM = { color: 0xf1ebdd, rough: 0.7 }, ROOF = { color: 0x55555c, rough: 0.9 }, STEP = { color: 0xb8b2a6, rough: 0.85 }, GLASS = { color: 0xffffff, rough: 0.16, metal: 0.45, emit: 1 }, PLAIN = { color: 0xffffff, rough: 0.6 };
const WALL = { color: 0xffffff, rough: 0.82 };
/** The four houses. Each faces +z, sits on y = 0 and has cellar walls going 7 m down for the hillside. */
export function housePlans() {
    const sash = uvOf(AT.sash), door = uvOf(AT.door), garage = uvOf(AT.garage), arch = uvOf(AT.arch), round = uvOf(AT.round), white = uvOf(AT.white);
    const start = (w, d, h) => {
        const k = new Kit();
        k.plainUv = [(white[0] + white[2]) / 2, (white[1] + white[3]) / 2];
        k.tag = 1;
        k.block(0, -7, 0, w, h + 7, d, WALL);
        k.tag = 0;
        return k;
    };
    const win = (k, x, y, z, w = 1.25, h = 1.9, ry = 0, uv = sash) => k.panel(x, y, z, w, h, ry, uv, GLASS);
    /** The back of a row house is plainer than the front but it is not blank. */
    const back = (k, d, floors) => { for (const y of floors)
        for (const x of [-2.7, 0, 2.7])
            win(k, x, y, -d / 2 - 0.03, 1.1, 1.7, Math.PI); k.panel(2.9, 1.38, -d / 2 - 0.03, 1.2, 2.6, Math.PI, door, PLAIN); k.box(0, floors[0] - 1.4, -d / 2 - 0.9, 6.6, 0.18, 1.8, STEP); for (const x of [-3.1, 3.1])
        k.post(x, 0, -d / 2 - 1.7, 0.08, floors[0] - 1.4, STEP, 5); };
    /** The flanks. In a row they are hidden by the neighbours, but the end house of a row shows one to the street. */
    const flank = (k, w, d, floors) => { for (const side of [1, -1])
        for (const y of floors)
            for (const z of [-0.3, 0.02, 0.31])
                win(k, side * (w / 2 + 0.03), y, z * d, 1.0, 1.6, side * Math.PI / 2); };
    const steps = (k, x, z, top) => { for (let s = 0; s < 5; s++)
        k.block(x, 0, z + 0.3 + (4 - s) * 0.34, 1.7, (top * (s + 1)) / 5, 0.36, STEP); };
    const out = [];
    { // Italianate: flat front, bracketed cornice, a slanted bay over the garage.
        const w = 9.3, d = 17, h = 10.4, f = d / 2, k = start(w, d, h);
        k.tag = 1;
        k.post(-1.9, 3.0, f, 1.75, 6.7, WALL, 6);
        k.tag = 0;
        k.post(-1.9, 9.7, f, 1.95, 0.3, TRIM, 6).post(-1.9, 2.8, f, 1.95, 0.25, TRIM, 6);
        for (const [a, fy] of [[0, 1], [1.047, 0.86], [-1.047, 0.86]])
            for (const y of [4.7, 8.0])
                win(k, -1.9 + Math.sin(a) * 1.54, y, f + Math.cos(a) * 1.54 * fy + 0.0, 1.05, 2.0, a);
        k.panel(-1.9, 1.3, f + 0.03, 3.3, 2.5, 0, garage, PLAIN);
        k.panel(2.6, 4.35, f + 0.03, 1.35, 2.7, 0, door, PLAIN);
        win(k, 2.6, 8.0, f + 0.03);
        steps(k, 2.6, f, 3.0);
        k.box(0, h + 0.1, f + 0.3, w + 0.3, 0.55, 0.9, TRIM);
        for (let b = -4; b <= 4; b += 2)
            k.box(b, h - 0.45, f + 0.25, 0.22, 0.6, 0.5, TRIM);
        k.box(0, h + 0.4, 0, w, 0.5, d, ROOF);
        k.block(2.5, h + 0.4, -3, 1.6, 1.3, 2, ROOF);
        k.box(0, 6.25, f + 0.04, w, 0.2, 0.1, TRIM);
        back(k, d, [4.7, 8.0]);
        flank(k, w, d, [4.7, 8.0]);
        out.push({ geometry: k.build(true, 'tint'), w, d, h: h + 0.65 });
    }
    { // Queen Anne: a gable to the street with a round attic window, and a square bay.
        const w = 9.0, d = 17, h = 8.4, f = d / 2, k = start(w, d, h);
        k.gable(0, h, 0, w + 0.7, 3.4, d + 0.5, ROOF);
        k.tag = 1;
        k.block(0, h, f - 0.2, w - 0.6, 0.01, 0.2, WALL);
        k.box(1.9, 5.7, f + 0.5, 3.4, 5.4, 1.0, WALL);
        k.tag = 0;
        k.gable(0, h - 0.02, f - 0.15, w - 0.2, 3.1, 0.3, TRIM);
        k.panel(0, h + 1.25, f + 0.03, 1.1, 1.1, 0, round, PLAIN);
        k.box(1.9, 8.5, f + 0.5, 3.7, 0.3, 1.2, TRIM);
        k.box(1.9, 2.95, f + 0.5, 3.7, 0.25, 1.2, TRIM);
        for (const y of [4.4, 7.0]) {
            win(k, 1.1, y, f + 1.03, 1.1, 1.9);
            win(k, 2.7, y, f + 1.03, 1.1, 1.9);
        }
        k.panel(1.9, 1.3, f + 0.03, 3.2, 2.5, 0, garage, PLAIN);
        k.panel(-2.6, 4.35, f + 0.03, 1.35, 2.7, 0, door, PLAIN);
        win(k, -2.6, 7.0, f + 0.03);
        steps(k, -2.6, f, 3.0);
        k.box(-2.6, 6.0, f + 0.75, 2.6, 0.2, 1.5, ROOF);
        back(k, d, [4.4, 7.0]);
        flank(k, w, d, [4.4, 7.0]);
        k.post(-3.7, 3.0, f + 1.35, 0.09, 3.0, TRIM, 6);
        k.post(-1.5, 3.0, f + 1.35, 0.09, 3.0, TRIM, 6);
        out.push({ geometry: k.build(true, 'tint'), w, d, h: h + 1.6 });
    }
    { // Edwardian flats: three storeys, a square bay the full height, a heavy cornice.
        const w = 9.3, d = 17, h = 11.6, f = d / 2, k = start(w, d, h);
        k.tag = 1;
        k.box(0.9, 7.2, f + 0.55, 4.6, 8.2, 1.1, WALL);
        k.tag = 0;
        for (const y of [4.6, 7.4, 10.0]) {
            win(k, -0.1, y, f + 1.13, 1.2, 1.9);
            win(k, 1.9, y, f + 1.13, 1.2, 1.9);
            win(k, -3.2, y, f + 0.03, 1.1, 1.8);
        }
        k.panel(1.6, 1.3, f + 0.03, 3.3, 2.5, 0, garage, PLAIN);
        k.panel(-3.2, 1.38, f + 0.03, 1.35, 2.7, 0, door, PLAIN);
        k.block(-3.2, 0, f + 0.3, 1.7, 0.18, 0.6, STEP);
        k.box(0, h + 0.15, f + 0.4, w + 0.4, 0.7, 1.1, TRIM);
        k.box(0.9, 3.0, f + 0.55, 4.9, 0.25, 1.3, TRIM);
        k.box(0, h + 0.45, 0, w, 0.5, d, ROOF);
        for (const y of [5.95, 8.75])
            k.box(0, y, f + 0.04, w, 0.16, 0.1, TRIM);
        back(k, d, [4.6, 7.4, 10.0]);
        flank(k, w, d, [4.6, 7.4, 10.0]);
        out.push({ geometry: k.build(true, 'tint'), w, d, h: h + 0.7 });
    }
    { // The stucco house of the avenues: living room over the garage, an arched window, a strip of tile.
        const w = 9.3, d = 16, h = 7.2, f = d / 2, k = start(w, d, h);
        k.panel(-1.6, 1.25, f + 0.03, 3.4, 2.4, 0, garage, PLAIN);
        k.panel(-1.3, 5.0, f + 0.03, 2.3, 2.9, 0, arch, GLASS);
        win(k, 2.7, 5.0, f + 0.03, 1.1, 1.7);
        k.panel(2.9, 1.38, f - 1.2, 1.3, 2.6, 0, door, PLAIN);
        k.tag = 1;
        k.box(3.0, 1.5, f - 0.5, 0.3, 3.0, 1.4, WALL);
        k.tag = 0;
        k.box(0, h + 0.05, f + 0.25, w + 0.2, 0.5, 0.9, { color: 0xb5532f, rough: 0.8 }, 0, 0.5);
        k.box(0, h + 0.25, 0, w, 0.4, d, ROOF);
        k.box(0, 3.2, f + 0.04, w, 0.14, 0.1, TRIM);
        back(k, d, [4.9]);
        flank(k, w, d, [4.9]);
        out.push({ geometry: k.build(true, 'tint'), w, d, h: h + 0.45 });
    }
    return out;
}
/** The seven on Steiner Street, in the colours on the postcard. */
export const LADIES = [0xd8c9a0, 0x9fb9c8, 0xe9d8a6, 0xb8cdb0, 0xe2b9a4, 0xc7c0dc, 0xdfe2c8];
export function createHouseMaterial(sheet, sky, lamps, world) {
    const material = new THREE.MeshStandardMaterial({ map: sheet, vertexColors: true, roughness: 1 });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, lamps.uniforms, { uNight: sky.uniforms.uLamps, uWorld: world });
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 matl;\nattribute float tint;\nvarying vec3 vMatl;\nvarying float vLit;\nvarying vec3 vHousePos;\nvarying vec3 vHouseFacing;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvHousePos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\nvHouseFacing = mat3(instanceMatrix) * normal;\n#else\nvHousePos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHouseFacing = normal;\n#endif')
            // Only the walls take the house's paint; trim, roof and glass keep their own colour.
            .replace('#include <color_vertex>', 'vColor = vec4(color, 1.0);\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb *= mix(vec3(1.0), instanceColor.rgb, tint);\nvLit = step(0.42, fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453));\n#else\nvLit = 1.0;\n#endif\nvMatl = matl;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vMatl;\nvarying float vLit;\nvarying vec3 vHousePos;\nvarying vec3 vHouseFacing;\nuniform float uNight;\n' + WORLD_GLSL + '\n' + LAMP_GLSL)
            .replace('#include <roughnessmap_fragment>', 'float pane = vMatl.z * (1.0 - smoothstep(0.25, 0.6, dot(sampledDiffuseColor.rgb, vec3(0.33))));\nfloat roughnessFactor = mix(vMatl.x, 0.12, pane);')
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(0.0, vMatl.y, pane);')
            .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * pane * uNight * vLit * 0.8;\nif (uNight > 0.002) totalEmissiveRadiance += diffuseColor.rgb * lampLight(vHousePos, normalize(vHouseFacing)) * (1.0 - pane * 0.8) * 0.8 * uNight;');
    };
    material.customProgramCacheKey = () => 'house3';
    return material;
}
