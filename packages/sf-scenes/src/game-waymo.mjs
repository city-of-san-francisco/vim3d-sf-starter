import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, SRGBColorSpace } from 'three';
import { carLocal } from './game-on-foot.mjs';
import { carDriverEye } from './vehicles/car-asset.mjs';

export const WAYMO = 'waymo-i-pace';
const climates = ['Off', 'Cool', 'Warm'];

export function advanceFixedWaymo(state, elapsed, roadSurface) {
  const speed = 4;
  const next = carLocal(state, 0, elapsed * speed);
  const y = roadSurface(next.x, next.z);
  return Number.isFinite(y) ? { ...state, ...next, y, speed } : { ...state, speed: 0 };
}

export function attachWaymoCabin(container, body, signal, { onDrive, onLight, onChange }) {
  const camera = new PerspectiveCamera(74, 1, 0.055, 650);
  const root = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const screen = new Mesh(new PlaneGeometry(0.32, 0.16), new MeshBasicMaterial({ map: texture }));
  screen.rotation.y = Math.PI;
  root.add(screen, camera);
  body.add(root);
  const status = container.querySelector('output');
  const takeover = container.querySelector('#waymo-drive');
  const climate = container.querySelector('#waymo-climate');
  const display = container.querySelector('#waymo-display');
  const light = container.querySelector('#waymo-light');
  let climateIndex = 0, powered = true, mode = '', cabinLight = false;

  function refresh() {
    container.hidden = !mode;
    takeover.hidden = mode !== 'passenger';
    const riding = mode === 'passenger';
    status.textContent = riding ? 'AUTONOMOUS RIDE' : 'MANUAL CONTROL';
    climate.textContent = `Climate: ${climates[climateIndex]}`;
    display.setAttribute('aria-pressed', powered);
    light.setAttribute('aria-pressed', cabinLight);
    ctx.fillStyle = powered ? '#142836' : '#11151a';
    ctx.fillRect(0, 0, 256, 128);
    if (powered) {
      ctx.fillStyle = '#74e6de';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('WAYMO', 16, 42);
      ctx.fillStyle = '#e7f5ff';
      ctx.font = '17px monospace';
      ctx.fillText(riding ? 'AUTONOMOUS RIDE' : 'MANUAL CONTROL', 16, 72);
      ctx.fillStyle = ['#9bb1c0', '#85c7ff', '#ffb47e'][climateIndex];
      ctx.fillText(`CLIMATE ${climates[climateIndex].toUpperCase()}`, 16, 104);
    }
    texture.needsUpdate = true;
  }

  function bind(button, action) {
    button.addEventListener('click', () => {
      action();
      button.blur();
      refresh();
      onChange();
    }, { signal });
  }
  bind(takeover, onDrive);
  bind(climate, () => { climateIndex = (climateIndex + 1) % climates.length; });
  bind(display, () => { powered = !powered; });
  bind(light, onLight);
  return {
    camera,
    fit(spec) {
      root.visible = spec.archetype === WAYMO;
      if (!root.visible) return;
      const [x, y, z] = carDriverEye(spec);
      camera.position.set(-x, y, z - 0.14);
      camera.rotation.set(-0.085, Math.PI + 0.12, 0, 'YXZ');
      screen.position.set(0, y - 0.29, z + 0.77);
    },
    show(nextMode, interior) {
      if (mode === nextMode && cabinLight === interior) return;
      mode = nextMode;
      cabinLight = interior;
      refresh();
    },
    dispose() {
      root.removeFromParent();
      screen.geometry.dispose();
      screen.material.dispose();
      texture.dispose();
    },
  };
}
