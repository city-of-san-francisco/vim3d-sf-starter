import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { CAR_CAMERAS } from './driving.mjs';

const { clamp } = MathUtils;
const orbitViews = [
  { id: 'wide-chase', label: 'Wide chase', fov: 60 },
  { id: 'rear-quarter', label: 'Low rear quarter', fov: 55 },
  { id: 'orbit', label: 'Orbit look-at', fov: 58, description: 'Drag to orbit the vehicle; scroll to zoom' },
];

export const DRIVE_CAMERAS = [...CAR_CAMERAS, ...orbitViews];

export function createDriveCameraRig(surface) {
  const cameras = new Map(orbitViews.map(({ id, fov }) => [id, new PerspectiveCamera(fov, 1, 0.055, 12000)]));
  const target = new Vector3(), offset = new Vector3();
  let azimuth = 0.45, elevation = 0.35, zoom = 1.65, followY;
  let settling = false;
  return {
    get: id => cameras.get(id),
    drag(dx, dy) {
      azimuth = (azimuth + dx * 0.008) % (2 * Math.PI);
      elevation = clamp(elevation + dy * 0.008, -0.22, Math.PI / 2 - 0.08);
    },
    zoom(delta) {
      zoom = clamp(zoom * Math.exp(delta * 0.0015), 0.9, 4.5);
    },
    resetFollow() {
      followY = undefined;
      settling = false;
    },
    get settling() { return settling; },
    update(id, position, yaw, body, groundY, elapsed = 0) {
      const camera = cameras.get(id);
      if (!camera) return;
      const { lengthM, widthM, heightM } = body;
      target.copy(position);
      target.y += heightM * 0.54;
      let cameraY = target.y;
      if (id === 'orbit') {
        const distance = Math.hypot(lengthM, widthM, heightM) * zoom;
        const span = distance * Math.cos(elevation);
        offset.set(-span * Math.sin(azimuth), distance * Math.sin(elevation), -span * Math.cos(azimuth));
        followY = followY === undefined ? target.y : MathUtils.lerp(followY, target.y, -Math.expm1(-elapsed * 16));
        settling = Math.abs(target.y - followY) > 0.005;
        if (!settling) followY = target.y;
        cameraY = followY;
      } else if (id === 'wide-chase') {
        offset.set(0, lengthM * 0.95, -lengthM * 2.05);
      } else {
        offset.set(-widthM * 1.3 - lengthM * 0.9, heightM * 0.22, -lengthM * 1.05);
      }
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      camera.position.set(target.x + offset.x * cos + offset.z * sin, cameraY + offset.y,
        target.z - offset.x * sin + offset.z * cos);
      camera.position.y = Math.max(camera.position.y, (surface(camera.position.x, camera.position.z) ?? groundY) + 0.45);
      if (id === 'rear-quarter') {
        const aimRoom = clamp((camera.aspect - 1) / 0.6, 0, 1);
        const left = lengthM * 0.27 * aimRoom / Math.hypot(offset.x, offset.z);
        offset.set(camera.position.x - target.x, 0, camera.position.z - target.z);
        target.x -= offset.z * left;
        target.z += offset.x * left;
      }
      camera.lookAt(target);
    },
  };
}

export function attachDriveCameraInput(canvas, { rig, redraw, signal }) {
  let driving = false, orbiting = false, drag;
  function cancel() {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  canvas.addEventListener('pointerdown', event => {
    if (!driving) return;
    event.stopImmediatePropagation();
    if (!orbiting || drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(drag.id);
  }, { capture: true, signal });
  canvas.addEventListener('pointermove', event => {
    if (!driving) return;
    event.stopImmediatePropagation();
    if (drag?.id !== event.pointerId) return;
    rig.drag(event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
    redraw();
  }, { capture: true, signal });
  canvas.addEventListener('wheel', event => {
    if (!driving) return;
    event.stopImmediatePropagation();
    if (!orbiting || event.ctrlKey) return;
    event.preventDefault();
    rig.zoom(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1));
    redraw();
  }, { capture: true, passive: false, signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (drag?.id === event.pointerId) cancel();
    }, { signal });
  }
  return {
    cancel,
    setMode(game, orbit) {
      driving = game;
      orbiting = orbit;
      if (!orbiting) cancel();
      canvas.classList.toggle('orbit-camera', orbiting);
    },
  };
}
