/**
 * The material every sculpted model wears.
 *
 * Colour, roughness, metalness and glow are carried per vertex (see `model/sdf.ts`), so a
 * whole creature is one mesh and one draw. A soft rim of sky light lifts figures off the
 * ground behind them, and `flash` whitens a model for the instant it is struck.
 */
import * as THREE from 'three';
/** Shared by every sculpted material. The stage dims the rim at night. */
export const sculptLight = { uRim: { value: 0.32 } };
export function createSculptMaterial(options = {}) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, transparent: !!options.transparent });
    material.flash = { value: 0 };
    material.fade = { value: 1 };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uFlash = material.flash;
        shader.uniforms.uFade = material.fade;
        shader.uniforms.uRim = sculptLight.uRim;
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 matl;\nvarying vec3 vMatl;\nvarying vec3 vSculptAt;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatl = matl;\nvSculptAt = position;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vMatl;\nvarying vec3 vSculptAt;\nuniform float uFlash;\nuniform float uFade;\nuniform float uRim;')
            // Cloth has a weave and skin has a grain, both too fine to model. Within arm's length the surface is roughened by them.
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 sCell = floor(vSculptAt * 210.0);
        float sGrain = fract(sin(dot(sCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        normal = normalize(normal + (vec3(sGrain, fract(sGrain * 7.13), fract(sGrain * 13.7)) - 0.5) * 0.16 * (1.0 - metalnessFactor) * (1.0 - smoothstep(0.0015, 0.005, length(fwidth(vSculptAt)))));`)
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMatl.x, 0.04, 1.0);')
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMatl.y;')
            .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMatl.z * 2.6 + vec3(1.0, 0.94, 0.82) * uFlash;\ndiffuseColor.a *= uFade;')
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rimLight = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * (0.4 + 0.6 * saturate(normal.y * 0.5 + 0.5));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.72, 0.86, 1.0) * rimLight * uRim * (1.0 - metalnessFactor);`);
    };
    material.customProgramCacheKey = () => 'sculpt2' + (options.transparent ? 't' : '');
    return material;
}
/** A glossy ball with an iris painted on it. One texture serves every eye of that colour. */
const irisCache = new Map();
export function eyeMaterial(color, pupil = 0.4) {
    const key = color * 16 + Math.round(pupil * 10);
    let m = irisCache.get(key);
    if (m)
        return m;
    const size = 128, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d'), col = new THREE.Color(color), css = (k) => `rgb(${(col.r ** (1 / 2.2) * 255 * k) | 0},${(col.g ** (1 / 2.2) * 255 * k) | 0},${(col.b ** (1 / 2.2) * 255 * k) | 0})`;
    c.fillStyle = '#f4f1ea';
    c.fillRect(0, 0, size, size);
    // The sphere's front pole is the middle of the texture.
    const cx = size / 2, cy = size / 2, r = size * 0.3;
    const shade = c.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
    shade.addColorStop(0, css(1.25));
    shade.addColorStop(0.75, css(0.85));
    shade.addColorStop(1, css(0.35));
    c.fillStyle = shade;
    c.beginPath();
    c.ellipse(cx, cy, r * 0.5, r, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0a0806';
    c.beginPath();
    c.ellipse(cx, cy, r * pupil * 0.5, r * pupil, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(12,8,6,0.75)';
    c.lineWidth = 2.5;
    c.beginPath();
    c.ellipse(cx, cy, r * 0.5, r, 0, 0, Math.PI * 2);
    c.stroke();
    // A painted catch-light keeps the eye alive when the sun is behind the head.
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath();
    c.ellipse(cx - r * 0.16, cy - r * 0.36, r * 0.085, r * 0.17, 0, 0, Math.PI * 2);
    c.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.MeshPhysicalMaterial({ map: texture, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 });
    irisCache.set(key, m);
    return m;
}
let eyeGeometry = null;
/** An eyeball of the given radius looking down +z. */
export function createEye(radius, color, pupil) {
    // A sphere's texture wraps twice as far round as up, hence the squashed iris above.
    eyeGeometry ??= new THREE.SphereGeometry(1, 20, 14).rotateY(-Math.PI / 2);
    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial(color, pupil));
    eye.scale.setScalar(radius);
    return eye;
}
