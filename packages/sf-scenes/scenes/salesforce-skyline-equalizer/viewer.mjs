import { compileScene, evaluateFrame } from '@vim3d/core';
import { Vim3DPresentation, Vim3DThreeScene } from '@vim3d/threejs';
import { Color, WebGLRenderer } from 'three';
import { audibleScoreTime, audioAtFrame, createBackingLoop, fps, frameCount } from './score.mjs';

const sound = document.querySelector('#sound');
const status = document.querySelector('#status');
const meters = [...document.querySelectorAll('meter')];

function unwrap(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('; '));
  return result.value;
}

async function run() {
  const response = await fetch('./skyline.vim3d');
  if (!response.ok) throw new Error(`Could not load scene (${response.status})`);
  const scene = unwrap(compileScene({ path: 'skyline.vim3d', text: await response.text() }, { fps, frameCount }));
  const canvas = document.querySelector('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const adapter = new Vim3DThreeScene();
  const presentation = new Vim3DPresentation(adapter, renderer);
  adapter.scene.background = new Color(...scene.view.backgroundColor);
  const start = performance.now();
  let clock = () => (performance.now() - start) / 1000;
  let handle;
  let context;
  let source;
  let buffer;
  let drawnFrame;
  let width = 0;
  let height = 0;

  sound.disabled = false;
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
    const frame = Math.floor(clock() * fps) % frameCount;
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth && clientHeight && (drawnFrame !== frame || width !== clientWidth || height !== clientHeight)) {
      if (drawnFrame !== frame) {
        const snapshot = unwrap(evaluateFrame(scene, frame, { audio: audioAtFrame(frame) }));
        adapter.applyFrameSnapshot(snapshot);
        for (const meter of meters) meter.value = snapshot.channels[`/ch/${meter.id}/value`];
        drawnFrame = frame;
      }
      if (width !== clientWidth || height !== clientHeight) {
        width = clientWidth;
        height = clientHeight;
        renderer.setSize(width, height, false);
      }
      const camera = adapter.getCamera(scene.view.camera);
      camera.aspect = width / height;
      camera.zoom = Math.min(1, camera.aspect / 1.5);
      camera.updateProjectionMatrix();
      presentation.render(camera);
    }
    handle = requestAnimationFrame(draw);
  }
  draw();
  addEventListener('pagehide', ({ persisted }) => {
    if (persisted) return;
    cancelAnimationFrame(handle);
    source?.stop();
    void context?.close();
    presentation.dispose();
    adapter.dispose();
    renderer.dispose();
  });
}

run().catch(error => {
  status.textContent = error.message;
  sound.disabled = true;
});
