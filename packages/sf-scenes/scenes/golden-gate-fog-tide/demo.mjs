import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { Constructive3DPresentation, Constructive3DThreeScene } from '@constructive-3d/threejs';
import { WebGLRenderer } from 'three';
import { createAtmospherePlugin } from './atmosphere.mjs';
import { viewportFov } from './framing.mjs';

const canvas = document.querySelector('canvas');
const dial = document.querySelector('#weather');
const output = document.querySelector('output');
const play = document.querySelector('button');
const status = document.querySelector('#status');
const endFrame = Number(dial.max);

function showError(message) {
  status.textContent = message;
  status.hidden = false;
}

try {
  const result = compileScene({ path: 'golden-gate-fog-tide.c3d', text: GOLDEN_GATE_SCENE }, { frameCount: endFrame + 1 });
  if (result.diagnostics) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  const compiled = result.value;
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const adapter = new Constructive3DThreeScene();
  const presentation = new Constructive3DPresentation(adapter, renderer, {
    shadows: false,
    plugins: [createAtmospherePlugin(adapter, compiled.view.camera)],
  });
  let request, startTime, startFrame;
  let authoredFov;
  let lastSnapshot;

  function draw() {
    const camera = adapter.getCamera(compiled.view.camera);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.fov = viewportFov(authoredFov, camera.aspect);
    camera.updateProjectionMatrix();
    presentation.render(camera, undefined, lastSnapshot);
  }

  function seek(frame) {
    const result = evaluateFrame(compiled, frame);
    if (result.diagnostics) {
      showError(result.diagnostics.map(({ message }) => message).join('\n'));
      return false;
    }
    const snapshot = result.value;
    lastSnapshot = snapshot;
    authoredFov = snapshot.cameras.find(({ path }) => path === compiled.view.camera).camera.fovy;
    adapter.applyFrameSnapshot(snapshot);
    draw();
    dial.value = frame;
    output.value = `${Math.round(100 * snapshot.channels['/ch/weather-clock/value'])}%`;
    return true;
  }

  function stop() {
    cancelAnimationFrame(request);
    request = undefined;
    play.textContent = dial.valueAsNumber === endFrame ? 'Replay' : 'Play';
  }

  function tick(now) {
    startTime ??= now;
    const frame = Math.min(endFrame, startFrame + Math.floor((now - startTime) * compiled.fps / 1000));
    if ((frame !== dial.valueAsNumber && !seek(frame)) || frame === endFrame) stop();
    else request = requestAnimationFrame(tick);
  }

  function resize() {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }
  resize();
  if (seek(0)) {
    new ResizeObserver(() => { resize(); draw(); }).observe(canvas);
    dial.disabled = play.disabled = false;
    dial.addEventListener('input', () => { stop(); seek(dial.valueAsNumber); });
    play.addEventListener('click', () => {
      if (request !== undefined) return stop();
      if (dial.valueAsNumber === endFrame && !seek(0)) return;
      startTime = undefined;
      startFrame = dial.valueAsNumber;
      play.textContent = 'Pause';
      request = requestAnimationFrame(tick);
    });
  }
} catch (error) {
  showError(error.message);
}
