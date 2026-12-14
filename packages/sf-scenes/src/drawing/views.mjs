import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';

import { DRAWING_PRESET_NAMES } from './style.mjs';

function asTuple(point) {
  if (Array.isArray(point)) return [Number(point[0]), Number(point[1]), Number(point[2])];
  return [Number(point.x), Number(point.y), Number(point.z)];
}

/**
 * Derives a standard set of architectural drawing views (`axon-cut`, `plan`, `cutaway`,
 * `elevation`, `scene`) from a scene's world bounding box (`Box3` or `{ min, max }`).
 */
export function deriveDefaultViews(bounds) {
  const min = asTuple(bounds.min);
  const max = asTuple(bounds.max);
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  const sx = Math.max(1, max[0] - min[0]);
  const sy = Math.max(1, max[1] - min[1]);
  const sz = Math.max(1, max[2] - min[2]);
  const footprint = Math.max(sx, sz);
  const radius = Math.hypot(sx, sy, sz) * 0.5;
  const dist = Math.max(radius * 2.4, footprint * 1.4, 24);
  // Default horizontal section cut sits in the lower-mid architectural zone so walls/volumes read clearly.
  const planCut = Number((min[1] + Math.min(sy * 0.35, Math.max(4, sy * 0.25))).toFixed(2));
  const axonCut = Number((min[1] + Math.min(sy * 0.52, Math.max(6, sy * 0.42))).toFixed(2));
  const focusY = min[1] + sy * 0.32;

  return [
    {
      id: 'axon-cut',
      label: 'Axon Cut',
      kind: 'ortho',
      eye: [cx - dist * 0.72, focusY + dist * 0.62, cz + dist * 0.72],
      look: [cx, focusY, cz],
      span: Math.max(footprint * 0.92, sy * 1.4),
      cut: axonCut,
      clip: [],
    },
    {
      id: 'plan',
      label: 'Plan',
      kind: 'ortho',
      eye: [cx, max[1] + dist, cz],
      look: [cx, min[1], cz],
      up: [0, 0, -1],
      span: Math.max(sx, sz) * 1.08,
      cut: planCut,
      clip: [],
    },
    {
      id: 'cutaway',
      label: 'Cutaway',
      kind: 'perspective',
      eye: [cx + dist * 0.82, focusY + dist * 0.46, cz + dist * 0.82],
      look: [cx, focusY, cz],
      fov: 31,
      cut: axonCut,
      clip: [{ normal: [-1, 0, 0], through: [cx, focusY, cz] }],
    },
    {
      id: 'elevation',
      label: 'Axon Full',
      kind: 'ortho',
      eye: [cx - dist * 0.76, focusY + dist * 0.54, cz + dist * 0.76],
      look: [cx, focusY, cz],
      span: Math.max(footprint * 0.96, sy * 1.45),
      cut: null,
      clip: [],
    },
    {
      id: 'scene',
      label: 'Scene Cam',
      kind: 'scene',
      cut: null,
      clip: [],
    },
  ];
}

/** Creates an orthographic or perspective camera matching a data-driven view specification. */
export function createCameraForView(view, width, height) {
  const aspect = Math.max(1e-3, width / Math.max(1, height));
  let camera;
  if (view.kind === 'ortho') {
    const halfH = (view.span ?? 100) * 0.5;
    const halfW = halfH * aspect;
    const far = Math.max(4000, (view.span ?? 100) * 30);
    camera = new OrthographicCamera(-halfW, halfW, halfH, -halfH, -far, far);
  } else {
    const fov = view.fov ?? 31;
    camera = new PerspectiveCamera(fov, aspect, 0.25, 25000);
  }
  if (view.up) camera.up.set(view.up[0], view.up[1], view.up[2]);
  else camera.up.set(0, 1, 0);
  if (view.eye) camera.position.set(view.eye[0], view.eye[1], view.eye[2]);
  if (view.look) camera.lookAt(new Vector3(view.look[0], view.look[1], view.look[2]));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return camera;
}

/** Updates an orthographic or perspective camera's aspect ratio when the viewport resizes. */
export function updateCameraAspect(camera, view, width, height) {
  const aspect = Math.max(1e-3, width / Math.max(1, height));
  if (camera.isOrthographicCamera) {
    const halfH = (view?.span ?? (camera.top - camera.bottom)) * 0.5;
    const halfW = halfH * aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
  } else if (camera.isPerspectiveCamera) {
    camera.aspect = aspect;
  }
  camera.updateProjectionMatrix();
}

/**
 * Parses drawing viewer parameters from a URL hash (`#view=plan&preset=blueprint&cut=12&paper=1`)
 * or query string.
 */
export function parseDrawingState(input = '') {
  const raw = String(input ?? '').replace(/^[#?]/, '');
  const params = new URLSearchParams(raw);
  const state = {};
  const view = params.get('view');
  if (view) state.view = view;
  const preset = params.get('preset');
  if (preset && DRAWING_PRESET_NAMES.includes(preset)) state.preset = preset;
  if (params.has('cut')) {
    const cutRaw = params.get('cut');
    if (cutRaw === 'none' || cutRaw === 'off' || cutRaw === '') {
      state.cut = null;
    } else {
      const parsed = Number(cutRaw);
      if (Number.isFinite(parsed)) state.cut = parsed;
    }
  }
  if (params.has('paper')) state.paper = params.get('paper') !== '0' && params.get('paper') !== 'false';
  if (params.has('outline')) state.outline = params.get('outline') !== '0' && params.get('outline') !== 'false';
  if (params.has('shot')) state.shot = params.get('shot') === '1' || params.get('shot') === 'true';
  if (params.has('dpr')) {
    const dpr = Number(params.get('dpr'));
    if (Number.isFinite(dpr) && dpr > 0 && dpr <= 4) state.dpr = dpr;
  }
  return state;
}

/** Serializes drawing viewer state into a compact URL hash string. */
export function formatDrawingHash(state) {
  const params = new URLSearchParams();
  if (state.view) params.set('view', state.view);
  if (state.preset) params.set('preset', state.preset);
  if (state.cut === null) params.set('cut', 'off');
  else if (typeof state.cut === 'number' && Number.isFinite(state.cut)) params.set('cut', String(Number(state.cut.toFixed(2))));
  if (state.paper === false) params.set('paper', '0');
  if (state.outline === false) params.set('outline', '0');
  if (state.shot) params.set('shot', '1');
  if (typeof state.dpr === 'number' && Number.isFinite(state.dpr)) params.set('dpr', String(state.dpr));
  const encoded = params.toString();
  return encoded ? `#${encoded}` : '';
}
