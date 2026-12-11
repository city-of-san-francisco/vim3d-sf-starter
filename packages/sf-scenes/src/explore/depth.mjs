/**
 * What every pass over the finished picture needs in order to turn a pixel back into a
 * place: the depth the scene was drawn with, and the camera it was drawn from. `Stage`
 * keeps one set of these uniforms and hands it to each pass.
 */
import * as THREE from 'three';
export function createViewUniforms(camera) {
    return {
        tColor: { value: null }, tDepth: { value: null },
        uNear: { value: camera.near }, uFar: { value: camera.far },
        uCamPos: { value: new THREE.Vector3() }, uCamWorld: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
        /** Half the width and half the height of the view at a distance of one, and the size of one pixel of the scene. */
        uTan: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2() },
        /** Haze near the ground and haze in the air above it, per metre. */
        uHaze: { value: new THREE.Vector2(0.000035, 0.000028) },
    };
}
/** Declares those uniforms, `float depthAt(vec2 uv)`, `vec3 viewAt(vec2 uv, float z)`, `vec3 rayAt(vec2 uv)`, `float grain(vec2 at)` and `float hazeTo(vec3 dir, float dist)`. */
export const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float uNear, uFar;
uniform vec3 uCamPos;
uniform mat4 uCamWorld, uView, uProj;
uniform vec2 uTan, uTexel, uHaze;
/** Distance in front of the camera of whatever was drawn at a point of the screen. Very large for the sky. */
float depthAt(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  #ifdef REVERSED
    return d <= 0.0 ? 1e7 : uNear * uFar / (uNear + d * (uFar - uNear));
  #else
    return d >= 1.0 ? 1e7 : uNear * uFar / (uFar - d * (uFar - uNear));
  #endif
}
/** A point of the screen at depth z, in the camera's own space. */
vec3 viewAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTan, -1.0) * z; }
/** The direction in the world that a point of the screen looks along. Not of length one: its length is the distance per unit of depth. */
vec3 rayAt(vec2 uv) { return mat3(uCamWorld) * vec3((uv * 2.0 - 1.0) * uTan, -1.0); }
/** Noise that differs from each pixel to the next and repeats nowhere near, for hiding steps. */
float grain(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))); }
/**
 * How much of something \`dist\` metres off along \`dir\` is lost to the air in between: 0 is none of it, 1 is all. Haze thins
 * with height as exp(-y / H), and this is its integral along the line of sight, for a thin layer near the ground and a
 * deeper one above it.
 */
float hazeTo(vec3 dir, float dist) {
  float dy = dir.y;
  float low = abs(dy) > 1e-4 ? (1.0 - exp(-dy * dist / 90.0)) / (dy / 90.0) : dist, high = abs(dy) > 1e-5 ? (1.0 - exp(-dy * dist / 1100.0)) / (dy / 1100.0) : dist;
  return 1.0 - exp(-uHaze.x * exp(-max(uCamPos.y, -40.0) / 90.0) * low - uHaze.y * exp(-max(uCamPos.y, 0.0) / 1100.0) * high);
}
`;
export const QUAD_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
