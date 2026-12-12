import { compileScene } from '@vim3d/core';
import { Vim3DPlayer } from '@vim3d/threejs';
import { Color, WebGLRenderer } from 'three';
import text from './golden-gate-fog-tide.vim3d';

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
  const result = compileScene({ path: 'golden-gate-fog-tide.vim3d', text }, { frameCount: endFrame + 1 });
  if (result.diagnostics) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(new Color(...result.value.view.backgroundColor));
  const player = new Vim3DPlayer(result.value, {
    renderer,
    onFrame(snapshot) {
      dial.value = snapshot.frame;
      output.value = `${Math.round(100 * snapshot.channels['/ch/weather-clock/value'])}%`;
      if (snapshot.frame === endFrame) play.textContent = 'Replay';
    },
    onDiagnostics: diagnostics => showError(diagnostics.map(({ message }) => message).join('\n')),
  });
  const observer = new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    player.redraw();
  });
  observer.observe(canvas);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  player.seek(0);
  dial.disabled = play.disabled = false;

  dial.addEventListener('input', () => {
    player.pause();
    player.seek(dial.valueAsNumber);
    play.textContent = dial.valueAsNumber === endFrame ? 'Replay' : 'Play';
  });
  play.addEventListener('click', () => {
    if (player.isPlaying) {
      player.pause();
      play.textContent = 'Play';
    } else {
      if (player.getFrame() === endFrame) player.seek(0);
      player.play();
      play.textContent = 'Pause';
    }
  });
} catch (error) {
  showError(error.message);
}
