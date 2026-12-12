/**
 * The light, and the passes that make a frame: Fly for Fog's renderer, set up so a Vim3D
 * player can draw through it. The player calls `render(scene, camera)` with its own scene
 * and camera, as it would a WebGLRenderer.
 *
 * A frame is drawn in these steps:
 *
 *  1. The picture of the sky is brought up to date if the sun has moved (`sky.mjs`), and
 *     the light the sky gives to walls and roofs is baked from it.
 *  2. The scene is drawn into a floating-point picture with a depth for every pixel.
 *  3. Karl, the fog, is drawn at half size from that depth (`fog.mjs`).
 *  4. One pass adds shade in corners, water and haze, and lays the fog over (`air.mjs`).
 *  5. Shafts of light round the sun are drawn at quarter size (`rays.mjs`).
 *  6. Bloom. The light meter reads the picture (`meter.mjs`), and the grade turns light
 *     into colours on the screen at the exposure the meter asks for (`grade.mjs`).
 *
 * The scene draws no water and no sky of its own: Vim3D's sky dome and lights are hidden,
 * and any material named `water` is drawn as the bed under the water instead.
 */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AirPass } from './air.mjs';
import { createViewUniforms } from './depth.mjs';
import { FogPass } from './fog.mjs';
import { Grade } from './grade.mjs';
import { Meter } from './meter.mjs';
import { buildNoise } from './noise.mjs';
import { buildFoam, buildWaveTile } from './ocean.mjs';
import { RaysPass } from './rays.mjs';
import { SkyState, createEnvironmentScene, createSkyDome } from './sky.mjs';
import { createWorldUniform } from './world-map.mjs';

const SHADOW_MAP = 4096;
/** Haze near the ground and haze in the air above it, per metre, on a clear noon. Evening air is thicker. */
const HAZE = [0.000035, 0.000028];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);

export class Stage {
  constructor(canvas, { pixelRatio = Math.min(globalThis.devicePixelRatio ?? 1, 1.75) } = {}) {
    this.canvas = canvas;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true });
    this.reversed = renderer.capabilities.reversedDepthBuffer;
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.sky = new SkyState();
    this.sun = new THREE.DirectionalLight(0xffffff, 4);
    /** Lifts shade a little where the sky cannot reach, such as under a pier. */
    this.fill = new THREE.HemisphereLight(0xd6e0f0, 0x8a7a66, 0.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    this.lights = new THREE.Group();
    this.lights.name = 'explore-light';
    this.lights.add(this.sun, this.sun.target, this.fill);
    /** How much fog stands between the camera and the sun, 0 to 1. It dims the sun and greys the sky. */
    this.murk = 0;
    this.time = { value: 0 };
    this.shadowRadius = 400;
    this.noise = buildNoise();
    this.world = createWorldUniform();
    this.drawn = { calls: 0, triangles: 0 };
    this.sky.uniforms.tNoise.value = this.noise.flat;
    this.dome = createSkyDome(this.sky);
    this.dome.name = 'explore-sky';
    this.envScene = createEnvironmentScene(this.sky);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = null;
    /** Seconds since the stage was made. Unlike `time`, which a host may reset for a repeatable picture, it only goes forward. */
    this.clock = 0;
    this.envAt = -Infinity;
    this.envStale = true;
    this.clear = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.clear.needsUpdate = true;
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 40000);
    this.view = createViewUniforms(this.camera);
    this.air = new AirPass(this.view, this.sky, this.clear, this.time, this.reversed, this.world);
    // The sea's wind waves and its foam, made once here.
    const waves = buildWaveTile(), sea = this.air.uniforms;
    sea.tWaves.value = waves.texture;
    sea.uWave.value = waves.range;
    sea.tFoam.value = buildFoam(renderer.capabilities.getMaxAnisotropy());
    this.fog = null;
    this.rays = null;
    this.karl = null;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.6, 1.25);
    this.grade = new Grade();
    this.meter = new Meter();
    this.frameTime = 1 / 60;
    this.seen = new WeakSet();
    this.bed = new THREE.MeshStandardMaterial({ color: '#6f6656', roughness: 1 });
    this.bed.name = 'explore-bed';
    this.size = new THREE.Vector2();
    /** Where the camera is in the world; a camera riding in a car has only its offset from the car as its position. */
    this.eye = new THREE.Vector3();
    this.resize();
  }

  /**
   * Tells the stage about the world it is drawing: the water level over the world square (`side` points across, -1000
   * where it is dry), the swell (`surf.mjs`) and the fog (`karl.mjs`).
   */
  setWorld({ level, side, centre, size, surf, karl }) {
    this.world.value.set(centre[0], centre[1], size);
    const u = this.air.uniforms;
    u.tLevel.value = level;
    u.uLevelMap.value.set(size, side, 1);
    u.tBed.value = surf.uniforms.tBed.value;
    u.tSwell.value = surf.uniforms.tSwell.value;
    u.uSwell.value = surf.uniforms.uSwell.value;
    u.uBedSize.value = surf.uniforms.uBedSize.value;
    this.karl = karl;
    this.fog = new FogPass(this.view, this.sky, karl, this.reversed, this.world);
    this.rays = new RaysPass(this.view, this.sky, this.fog.target.texture, this.reversed);
    u.tFog.value = this.fog.target.texture;
    // The fog and the rays are new, so they are sized now even though the canvas has not changed.
    this.resize(undefined, undefined, true);
  }

  /** The size the player sizes its camera to, in CSS pixels. */
  getSize(target = new THREE.Vector2()) {
    return this.renderer.getSize(target);
  }

  resize(width = this.canvas.clientWidth || globalThis.innerWidth || 800, height = this.canvas.clientHeight || globalThis.innerHeight || 600, force = false) {
    this.renderer.setSize(width, height, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.sceneTarget && size.equals(this.size) && !force) return;
    this.size.copy(size);
    this.sceneTarget?.dispose();
    this.hdrTarget?.dispose();
    const depth = new THREE.DepthTexture(size.x, size.y);
    depth.type = THREE.FloatType;
    this.sceneTarget = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
    this.hdrTarget = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
    this.view.uTexel.value.set(1 / size.x, 1 / size.y);
    this.fog?.setSize(size.x, size.y);
    this.rays?.setSize(size.x, size.y);
    if (this.fog) this.air.uniforms.uFogTexel.value.set(1 / this.fog.target.width, 1 / this.fog.target.height);
    this.bloom.setSize(size.x, size.y);
    this.grade.setSize(size.x, size.y);
  }

  /**
   * Advances the light: `sun` is a unit vector (x east, y up, z south), `hour` the solar hour the fog follows, and
   * `focus` the point the sun's shadow map is kept over.
   */
  update(dt, { sun, hour, focus }) {
    this.time.value += dt;
    this.clock += dt;
    this.frameTime = dt || 1 / 60;
    const sky = this.sky, karl = this.karl;
    karl?.update(dt, hour, this.time.value);
    this.murk = dt > 0 ? damp(this.murk, karl ? karl.over(this.eye, sky.lightDir) : 0, 1.2, dt) : (karl ? karl.over(this.eye, sky.lightDir) : 0);
    sky.setSun(sun, this.murk);
    sky.uniforms.uSkyTime.value = this.time.value;
    this.sun.color.copy(sky.lightColor);
    this.sun.intensity = sky.lightPower;
    // Under the fog there is light from everywhere and no sun to cast a shadow.
    this.sun.shadow.intensity = 1 - this.murk * 0.85;
    this.fill.intensity = 0.5 * sky.daylight * (1 + this.murk * 0.6) + 0.04;
    // The shadow map covers more ground the further the camera stands from what it looks at.
    const height = Math.max(0, this.eye.y - (focus?.y ?? 0));
    const want = clamp(this.eye.distanceTo(focus ?? this.eye) * 1.6 + 120 + height * 1.4, 160, 2600);
    this.shadowRadius = dt > 0 ? damp(this.shadowRadius, want, 2, dt) : want;
    const r = Math.ceil(this.shadowRadius / 8) * 8, shadow = this.sun.shadow, cam = shadow.camera, back = Math.max(2500, r * 3), texel = (2 * r) / SHADOW_MAP;
    if (cam.right !== r) {
      cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 10; cam.far = back * 2; cam.updateProjectionMatrix();
      // Bias is a fraction of the depth range, so it is restated in metres whenever the range changes.
      shadow.bias = -0.16 / (cam.far - cam.near);
      shadow.normalBias = Math.max(0.04, texel * 1.5);
    }
    const f = focus ?? this.eye;
    this.sun.target.position.set(Math.round(f.x / texel) * texel, Math.round(f.y / texel) * texel, Math.round(f.z / texel) * texel);
    this.sun.position.copy(this.sun.target.position).addScaledVector(sky.lightDir, back);
  }

  /** Makes a scene ready to be drawn here, once per object: shadows on, Vim3D's own sky and lights off, water drawn as its bed. */
  prepare(scene) {
    if (!this.seen.has(scene)) {
      this.seen.add(scene);
      scene.add(this.lights, this.dome);
    }
    scene.traverse(object => {
      if (this.seen.has(object)) return;
      this.seen.add(object);
      // Vim3D's own sky and lights, and the drive's flat water, are drawn by this stage instead.
      if (['@world', 'bay-water', 'horizon-seam-fill'].includes(object.name)) object.visible = false;
      if (!object.isMesh || object === this.dome) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.some(material => material?.name === 'water')) {
        object.material = Array.isArray(object.material)
          ? object.material.map(material => material.name === 'water' ? this.bed : material) : this.bed;
      }
      // Trees and the far city say themselves what casts a shadow.
      if (object.userData.ownShadows) return;
      if (!materials.some(material => material?.transparent)) object.castShadow = object.receiveShadow = true;
    });
  }

  render(scene, camera) {
    const { renderer, sky } = this, v = this.view;
    this.prepare(scene);
    this.camera = camera;
    camera.updateMatrixWorld();
    const eye = this.eye.setFromMatrixPosition(camera.matrixWorld);
    sky.uniforms.uSkyCam.value.copy(eye);
    // The picture of the sky first; the light the sky gives is baked from it, at most every second and a half.
    if (sky.render(renderer, eye.y)) this.envStale = true;
    if (!this.envTarget || (this.envStale && this.clock - this.envAt > 1.5)) {
      const old = this.envTarget;
      this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
      old?.dispose();
      this.envAt = this.clock;
      this.envStale = false;
    }
    scene.environment = this.envTarget.texture;
    scene.background = null;
    this.dome.matrixAutoUpdate = false;
    this.dome.matrix.makeScale(camera.far * 0.5, camera.far * 0.5, camera.far * 0.5).setPosition(eye);
    this.dome.matrixWorld.copy(this.dome.matrix);
    renderer.info.reset();
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);
    this.drawn.calls = renderer.info.render.calls;
    this.drawn.triangles = renderer.info.render.triangles;

    const tan = Math.tan((camera.fov * Math.PI) / 360), golden = sky.golden;
    v.tColor.value = this.sceneTarget.texture;
    v.tDepth.value = this.sceneTarget.depthTexture;
    v.uNear.value = camera.near;
    v.uFar.value = camera.far;
    v.uCamPos.value.copy(eye);
    v.uCamWorld.value.copy(camera.matrixWorld);
    v.uView.value.copy(camera.matrixWorldInverse);
    v.uProj.value.copy(camera.projectionMatrix);
    v.uTan.value.set(tan * camera.aspect, tan);
    // The air holds more at the ends of the day, which is what the low sun lights up.
    v.uHaze.value.set(HAZE[0] * (1 + 1.5 * golden), HAZE[1] * (1 + 1.8 * golden));
    this.fog?.render(renderer);
    this.air.render(renderer, this.hdrTarget);
    this.rays?.render(renderer, camera);
    this.bloom.render(renderer, null, this.hdrTarget, 0, false);
    this.meter.render(renderer, this.hdrTarget.texture, this.frameTime);
    // Exposure follows the sun: stopped down at noon, opened up as the light goes. The meter then corrects it for the view.
    const g = this.grade.uniforms;
    g.uExposure.value = lerp(1.55, 0.7, smoothstep(-0.2, 0.17, sky.sunDir.y));
    g.uOpen.value = lerp(1.75, 1.12, sky.night);
    g.uGolden.value = golden;
    this.grade.render(renderer, this.hdrTarget.texture, this.rays?.drawn ? this.rays.target.texture : null, this.meter.texture, this.time.value);
  }

  /** Bakes the sky's light again on the next frame, as after a jump to another hour. */
  refreshSky() {
    this.envStale = true;
    this.envAt = -Infinity;
  }

  /** Programs that failed to compile. A broken shader throws nothing and draws nothing, so this is the check to run. */
  brokenShaders() {
    const bad = [];
    for (const p of this.renderer.info.programs ?? []) {
      const d = p.diagnostics;
      if (d && !d.runnable) bad.push(`${p.name}: ${d.programLog} ${d.vertexShader.log} ${d.fragmentShader.log}`.trim());
    }
    return bad;
  }
}
