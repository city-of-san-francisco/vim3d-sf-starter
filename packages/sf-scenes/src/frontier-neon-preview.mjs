import { fromStorageGraph } from '@constructive-3d/core';
import { createBloomPlugin, Constructive3DPlayer } from '@constructive-3d/threejs';
import { SRGBColorSpace, TextureLoader, WebGLRenderer } from 'three';

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  return result.value;
}

async function start(canvas) {
  const response = await fetch('scene.json');
  if (!response.ok) throw new Error(`Could not load the scene: ${response.status}`);
  const payload = await response.json();
  if ('diagnostics' in payload) value(payload);
  const scene = value(fromStorageGraph(payload.graph));
  const capture = canvas.dataset.capture === 'true';
  const renderer = new WebGLRenderer({ canvas, preserveDrawingBuffer: capture });
  renderer.setSize(960, 540);
  const textures = new TextureLoader(), pending = [];
  const player = new Constructive3DPlayer(scene, {
    renderer, plugins: [createBloomPlugin({ threshold: 1.15, intensity: 0.52, radius: 0.64 })],
    loadTexture(asset) {
      let resolve, reject;
      pending.push(new Promise((done, fail) => { resolve = done; reject = fail; }));
      const texture = textures.load(asset, resolve, undefined, reject);
      texture.colorSpace = SRGBColorSpace;
      return texture;
    },
  });
  let frame = 0;
  player.addRenderHook({
    beforeRender() {
      const { scene: stage } = player.adapter;
      stage.backgroundRotation.y = stage.environmentRotation.y + frame / scene.fps * 0.006;
    },
  });
  value(player.renderFrame(0));
  await Promise.all([player.adapter.world.whenEnvironmentReady(), ...pending]);
  const lastFrame = Math.round(Number(canvas.dataset.seconds) * scene.fps);
  if (!capture) {
    const startTime = performance.now();
    const tick = now => {
      frame = Math.floor((now - startTime) / 1000 * scene.fps) % (lastFrame + 1);
      value(player.renderFrame(frame));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return;
  }
  async function post(path, body) {
    const result = await fetch(`/shot/${path}`, { method: 'POST', body });
    if (!result.ok) throw new Error(`Capture failed: ${result.status}`);
  }
  for (; frame <= lastFrame; frame++) {
    value(player.renderFrame(frame));
    const png = await new Promise(resolve => canvas.toBlob(resolve));
    if (!png) throw new Error('Canvas capture failed');
    await post(`frame-${String(frame).padStart(4, '0')}.png`, png);
  }
  await post('done');
}

start(document.querySelector('canvas')).catch(error => {
  document.body.textContent = error.message;
  console.error(error);
});
