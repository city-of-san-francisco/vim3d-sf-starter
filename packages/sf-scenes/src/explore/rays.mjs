/**
 * Shafts of light. When the sun is in front of the camera and something stands partly in
 * its way (a tower, a bridge, the edge of a cloud), the lit air beside the shadow shows
 * as rays. This pass makes them the cheap way: for every pixel it walks across the screen
 * toward the sun and adds up how much bright sky lies along the way. Where a building
 * blocks that line, the pixel gets less, and the difference is the ray.
 *
 * It runs at a quarter of the screen's width and height; rays are soft.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DEPTH_GLSL, QUAD_VERTEX } from './depth.mjs';
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
${DEPTH_GLSL}
uniform sampler2D tFog;
uniform vec3 uSunColor;
uniform vec2 uSunUv;
uniform float uSunShow;
void main() {
  const int N = 30;
  vec2 stepUv = (uSunUv - vUv) / float(N) * 0.94, uv = vUv + stepUv * grain(gl_FragCoord.xy);
  float sum = 0.0, weight = 1.0;
  for (int i = 0; i < N; i++) {
    uv += stepUv;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { weight *= 0.95; continue; }
    // Only sky counts, and only as much of it as is brighter than a sunlit wall: the sun, its glare, and lit cloud near it.
    vec3 c = texture2D(tColor, uv).rgb;
    float bright = depthAt(uv) > 1e6 ? max(0.0, dot(c, vec3(0.3, 0.5, 0.2)) - 1.3) : 0.0;
    sum += min(bright, 9.0) * texture2D(tFog, uv).a * weight;
    weight *= 0.95;
  }
  // Rays are strongest close to the sun on the screen and gone by the far side of it.
  vec2 off = (uSunUv - vUv) * vec2(uTan.x / uTan.y, 1.0);
  float near = exp(-dot(off, off) * 1.6);
  gl_FragColor = vec4(uSunColor * (sum / float(N)) * near * uSunShow * 0.16, 1.0);
}
`;
export class RaysPass {
    sky;
    target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    quad;
    uniforms;
    at = new THREE.Vector3();
    /** False when the sun is behind the camera or down, and the pass was skipped. */
    drawn = false;
    constructor(view, sky, fog, reversed) {
        this.sky = sky;
        this.uniforms = { ...view, tFog: { value: fog }, uSunColor: sky.uniforms.uSunColor, uSunUv: { value: new THREE.Vector2() }, uSunShow: { value: 0 } };
        const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, defines: reversed ? { REVERSED: 1 } : {}, depthTest: false, depthWrite: false, vertexShader: QUAD_VERTEX, fragmentShader: FRAGMENT });
        material.name = 'rays';
        this.quad = new FullScreenQuad(material);
    }
    setSize(width, height) { this.target.setSize(Math.max(2, Math.ceil(width / 4)), Math.max(2, Math.ceil(height / 4))); }
    render(renderer, camera) {
        // Where the sun is on the screen. Behind the camera, or once it is well down, there are no rays to draw.
        const sun = this.sky.sunDir, facing = camera.getWorldDirection(this.at).dot(sun), show = Math.max(0, Math.min(1, (facing - 0.05) * 4)) * Math.max(0, Math.min(1, (sun.y + 0.06) * 12));
        this.drawn = show > 0.01;
        if (!this.drawn)
            return;
        this.at.setFromMatrixPosition(camera.matrixWorld).addScaledVector(sun, 1000).project(camera);
        this.uniforms.uSunUv.value.set(this.at.x * 0.5 + 0.5, this.at.y * 0.5 + 0.5);
        this.uniforms.uSunShow.value = show;
        renderer.setRenderTarget(this.target);
        this.quad.render(renderer);
    }
}
