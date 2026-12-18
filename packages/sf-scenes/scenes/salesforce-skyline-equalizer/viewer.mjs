import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { Constructive3DThreeScene } from '@constructive-3d/threejs';
import { Color, Vector2, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { audibleScoreTime, audioAtFrame, createBackingLoop, fps, frameCount } from './score.mjs';
import { createWater, supportsHalfFloatTargets } from './water.mjs';

const sound = document.querySelector('#sound');
const status = document.querySelector('#status');
const meters = [...document.querySelectorAll('meter')];

function unwrap(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('; '));
  return result.value;
}

async function run() {
  const load = async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
    return response.text();
  };
  const [text, landmarks] = await Promise.all([load('skyline.c3d'), load('landmarks.inc')]);
  const scene = unwrap(compileScene({ path: 'skyline.c3d', text }, {
    fps, frameCount, readFile: path => path === 'landmarks.inc' ? landmarks : null,
  }));
  const fixed = new URLSearchParams(location.search).get('frame');
  const fixedFrame = fixed !== null && /^\d+$/.test(fixed) && Number.isSafeInteger(Number(fixed))
    ? Number(fixed) % frameCount : undefined;
  const canvas = document.querySelector('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const halfFloatTargets = supportsHalfFloatTargets(renderer.extensions);
  let refresh = true;
  const adapter = new Constructive3DThreeScene({ onEnvironmentChange: () => { refresh = true; } });
  adapter.scene.background = new Color(...scene.view.backgroundColor);
  const water = createWater(halfFloatTargets);
  adapter.scene.add(water);
  function applyFrame(frame) {
    const snapshot = unwrap(evaluateFrame(scene, frame, { audio: audioAtFrame(frame) }));
    // Three.js prefilters the HDR environment using another half-float target.
    adapter.applyFrameSnapshot(!halfFloatTargets && snapshot.world
      ? { ...snapshot, world: { ...snapshot.world, environment: undefined, skyLighting: false } }
      : snapshot);
    return snapshot;
  }
  applyFrame(0);
  const composer = halfFloatTargets ? new EffectComposer(renderer) : undefined;
  if (composer) {
    composer.addPass(new RenderPass(adapter.scene, adapter.getCamera(scene.view.camera)));
    composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.26, 0.61, 1.2));
    composer.addPass(new OutputPass());
  }
  const start = performance.now();
  let clock = () => (performance.now() - start) / 1000;
  let handle;
  let context;
  let source;
  let buffer;
  let drawnFrame;
  let width = 0;
  let height = 0;

  sound.disabled = fixedFrame !== undefined;
  if (fixedFrame !== undefined) sound.textContent = `Still · frame ${fixedFrame}`;
  sound.addEventListener('click', async () => {
    sound.disabled = true;
    try {
      if (source) {
        const time = clock();
        const mutedAt = performance.now();
        clock = () => time + (performance.now() - mutedAt) / 1000;
        source.stop();
        source.disconnect();
        source = undefined;
      } else {
        context ??= new AudioContext();
        await context.resume();
        buffer ??= createBackingLoop(context);
        const time = clock() % buffer.duration;
        const startedAt = context.currentTime;
        source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(context.destination);
        source.start(startedAt, time);
        clock = () => audibleScoreTime(context, startedAt, time);
      }
      sound.setAttribute('aria-pressed', String(Boolean(source)));
      sound.textContent = source ? 'Mute soundtrack' : 'Play soundtrack';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      sound.disabled = false;
    }
  });

  function draw() {
    const frame = fixedFrame ?? Math.floor(clock() * fps) % frameCount;
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth && clientHeight && (refresh || drawnFrame !== frame || width !== clientWidth || height !== clientHeight)) {
      refresh = false;
      if (drawnFrame !== frame) {
        const snapshot = applyFrame(frame);
        for (const meter of meters) meter.value = snapshot.channels[`/ch/${meter.id}/value`];
        drawnFrame = frame;
      }
      if (width !== clientWidth || height !== clientHeight) {
        width = clientWidth;
        height = clientHeight;
        renderer.setSize(width, height, false);
        composer?.setSize(width, height);
      }
      const camera = adapter.getCamera(scene.view.camera);
      camera.aspect = width / height;
      camera.zoom = Math.min(1, camera.aspect / 1.88);
      camera.updateProjectionMatrix();
      water.material.uniforms.time.value = frame / fps;
      renderer.toneMapping = adapter.toneMapping;
      if (composer) composer.render();
      else renderer.render(adapter.scene, camera);
    }
    handle = requestAnimationFrame(draw);
  }
  draw();
  addEventListener('pagehide', ({ persisted }) => {
    if (persisted) return;
    cancelAnimationFrame(handle);
    source?.stop();
    void context?.close();
    if (composer) {
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
    }
    water.dispose();
    water.geometry.dispose();
    adapter.dispose();
    renderer.dispose();
  });
}

run().catch(error => {
  status.textContent = error.message;
  sound.disabled = true;
});
