import { PlaneGeometry, UnsignedByteType } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const varying = 'varying vec2 waterPosition;';
const { ReflectorShader: base } = Reflector;
const waterShader = {
  ...base,
  uniforms: { ...base.uniforms, time: { value: 0 } },
  vertexShader: base.vertexShader.replace('varying vec4 vUv;', `varying vec4 vUv; ${varying}`)
    .replace('vUv = textureMatrix', 'waterPosition = position.xy; vUv = textureMatrix'),
  fragmentShader: base.fragmentShader.replace('varying vec4 vUv;', `varying vec4 vUv; ${varying} uniform float time;`)
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `
      float longWave = sin(waterPosition.y * 0.53 - time * 6.2831853);
      float shortWave = sin(waterPosition.y * 1.33 + waterPosition.x * 0.093 + time * 9.424778);
      vec2 warp = vec2(longWave + shortWave * 0.55, shortWave * 0.32) * 0.0045;
      vec3 reflected = texture2D(tDiffuse, clamp(vUv.xy / vUv.w + warp, 0.002, 0.998)).rgb;
      float ripples = sin(waterPosition.y * 0.27 + longWave * 0.55 + shortWave * 0.23);
      float brokenWave = 0.5 + 0.5 * sin(waterPosition.x * 0.065 + shortWave * 2.8);
      float glints = smoothstep(0.84, 1.0, ripples) * brokenWave;
      vec4 base = vec4(reflected * 0.72 + vec3(0.008, 0.024, 0.045)
        + glints * vec3(0.035, 0.061, 0.095), 1.0);
    `),
};

export function supportsHalfFloatTargets(extensions) {
  return extensions.has('EXT_color_buffer_half_float') || extensions.has('EXT_color_buffer_float');
}

export function createWater(halfFloatTargets) {
  const water = new Reflector(new PlaneGeometry(2100, 1100), {
    color: '#92aabd', textureWidth: 768, textureHeight: 384, multisample: 0, shader: waterShader,
  });
  if (!halfFloatTargets) water.getRenderTarget().texture.type = UnsignedByteType;
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -4.9, 658);
  return water;
}
