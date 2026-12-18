import { fromStorageGraph } from '@constructive-3d/core';
import { Constructive3DPlayer } from '@constructive-3d/threejs';
import { ElevationSources } from '@constructive-3d/tiles';
import { TileBuilders } from '@constructive-3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@constructive-3d/tiles/esm/three.js';
import { Box3, MOUSE, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import localTileBuilders from '../tile-builders.mjs';
import { createDrawingRenderer, DRAWING_PRESET_NAMES, DRAWING_PRESETS } from './style.mjs';
import {
  createCameraForView,
  deriveDefaultViews,
  formatDrawingHash,
  parseDrawingState,
  updateCameraAspect,
} from './views.mjs';

function unwrap(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  return result.value;
}

function isSceneFurniture(object) {
  for (let node = object; node; node = node.parent) {
    if (node.userData?.constructive3dHelper || node.userData?.constructive3dWorld) return true;
  }
  return false;
}

function countMeshes(scene) {
  let count = 0;
  scene.traverseVisible(object => {
    if (object.isMesh && !isSceneFurniture(object)) count++;
  });
  return count;
}

async function waitForSceneReady(scene, timeoutMs = 4000) {
  const deadline = performance.now() + timeoutMs;
  let lastCount = countMeshes(scene);
  let stableChecks = 0;
  while (performance.now() < deadline && stableChecks < 3) {
    await new Promise(resolve => setTimeout(resolve, 150));
    const current = countMeshes(scene);
    if (current !== lastCount) {
      lastCount = current;
      stableChecks = 0;
    } else {
      stableChecks++;
    }
  }
}

const BACKDROP_PATTERN = /(?:^|[-_/])(sunset|sf-horizon|horizon|apron|terrain|ground|base|water|bay|ocean|sea)\b/i;

function measureSceneBounds(scene) {
  const focus = new Box3();
  const full = new Box3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(object => {
    if (!object.isMesh || isSceneFurniture(object)) return;
    const name = `${object.parent?.name ?? ''}/${object.name ?? ''}`;
    if (/(?:^|[-_/])(sunset|sf-horizon)\b/i.test(name)) return;
    full.expandByObject(object);
    if (!BACKDROP_PATTERN.test(name)) focus.expandByObject(object);
  });
  if (!focus.isEmpty()) return focus;
  if (!full.isEmpty()) return full;
  return new Box3(new Vector3(-50, 0, -50), new Vector3(50, 40, 50));
}

function niceScaleLength(metres) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
  return steps.find(step => step >= metres * 0.7) ?? Math.round(metres);
}

export async function start(canvas) {
  const statusEl = document.getElementById('status');
  const query = new URLSearchParams(location.search);
  const shotsParam = query.get('shots');
  const sizeParam = query.get('size');
  const configRes = await fetch('/drawing.json').catch(() => null);
  const serverConfig = configRes?.ok ? await configRes.json() : {};
  const hashState = { ...parseDrawingState(location.search), ...parseDrawingState(location.hash) };

  const capture = Boolean(shotsParam) || Boolean(hashState.shot);
  if (capture) document.body.classList.add('shot-mode');

  const response = await fetch('/scene.json');
  if (!response.ok) throw new Error(`Could not load the scene: ${response.status}`);
  const payload = await response.json();
  if ('diagnostics' in payload) unwrap(payload);

  const builders = new TileBuilders(payload.builders ? localTileBuilders : []);
  const elevation = new ElevationSources();
  const compiled = unwrap(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(compiled, { signal: AbortSignal.timeout(45_000) });

  const initialPreset = hashState.preset ?? serverConfig.preset ?? 'architectural';
  const webgl = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  const { renderer, style } = createDrawingRenderer(webgl, {
    preset: initialPreset,
    paperMode: hashState.paper ?? serverConfig.paper ?? true,
    outlineEnabled: hashState.outline ?? true,
  });

  const player = new Constructive3DPlayer(compiled, {
    renderer,
    shadows: false,
    ambientOcclusion: false,
    camera: payload.view?.camera,
    onDiagnostics: console.error,
  });

  const detachTiles = attachTileBuilders(player, compiled, builders, { onError: console.error });

  const applyViewportSize = () => {
    let width = canvas.clientWidth || window.innerWidth || 1280;
    let height = canvas.clientHeight || window.innerHeight || 720;
    if (sizeParam && /^\d+x\d+$/.test(sizeParam)) {
      const [w, h] = sizeParam.split('x').map(Number);
      if (w > 0 && h > 0) {
        width = w;
        height = h;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
    }
    const dpr = hashState.dpr ?? (capture ? 2 : Math.min(window.devicePixelRatio || 1, 2));
    webgl.setPixelRatio(dpr);
    webgl.setSize(width, height, false);
    return { width, height };
  };

  let { width, height } = applyViewportSize();
  unwrap(player.renderFrame(0));
  if (payload.builders) await waitForSceneReady(player.adapter.scene, capture ? 6000 : 1500);
  if (statusEl) statusEl.classList.add('hidden');

  const bounds = measureSceneBounds(player.adapter.scene);
  const views = deriveDefaultViews(bounds);
  const center = bounds.getCenter(new Vector3());

  let activeView = views.find(v => v.id === (hashState.view ?? serverConfig.view)) ?? views[0];
  let activeCamera = null;
  let controls = null;
  let verticalClips = [];
  let pendingDraw = false;

  const scheduleDraw = () => {
    if (pendingDraw) return;
    pendingDraw = true;
    requestAnimationFrame(() => {
      pendingDraw = false;
      player.redraw();
      updateTitleBlock();
    });
  };

  const sceneNameEl = document.getElementById('scene-name');
  if (sceneNameEl && serverConfig.sceneName) sceneNameEl.textContent = serverConfig.sceneName;

  const cutEnabledEl = document.getElementById('cut-enabled');
  const cutSliderEl = document.getElementById('cut-slider');
  const cutValueEl = document.getElementById('cut-value');
  const paperToggleEl = document.getElementById('paper-toggle');
  const outlineToggleEl = document.getElementById('outline-toggle');
  const weightSliderEl = document.getElementById('weight-slider');
  const weightValueEl = document.getElementById('weight-value');
  const clipXBtn = document.getElementById('clip-x');
  const clipZBtn = document.getElementById('clip-z');
  const tbTitle = document.getElementById('tb-title');
  const tbCut = document.getElementById('tb-cut');
  const scaleBarEl = document.getElementById('scale-bar');
  const scaleLineEl = document.getElementById('scale-line');
  const scaleLabelEl = document.getElementById('scale-label');
  const northArrowEl = document.getElementById('north-arrow');

  const minCut = Math.floor(bounds.min.y);
  const maxCut = Math.ceil(bounds.max.y + 1);
  if (cutSliderEl) {
    cutSliderEl.min = String(minCut);
    cutSliderEl.max = String(maxCut);
  }

  const syncHash = () => {
    if (capture) return;
    const state = style.getState();
    const next = formatDrawingHash({
      view: activeView.id,
      preset: state.preset,
      cut: state.cutY,
      paper: state.paperMode,
      outline: state.outlineEnabled,
    });
    if (next !== location.hash) history.replaceState(null, '', next);
  };

  const updateTitleBlock = () => {
    const state = style.getState();
    if (tbTitle) tbTitle.textContent = `${serverConfig.sceneName || 'Scene'} · ${activeView.label}`;
    if (tbCut) {
      tbCut.textContent = typeof state.cutY === 'number'
        ? `Cut ${state.cutY.toFixed(1)} m`
        : 'Uncut';
    }
    const isPlan = activeView.id === 'plan' && activeCamera?.isOrthographicCamera;
    if (northArrowEl) northArrowEl.classList.toggle('visible', Boolean(isPlan));
    if (scaleBarEl && scaleLineEl && scaleLabelEl) {
      scaleBarEl.classList.toggle('visible', Boolean(isPlan));
      if (isPlan) {
        const visibleHeight = (activeCamera.top - activeCamera.bottom) / activeCamera.zoom;
        const metresPerPx = visibleHeight / Math.max(1, height);
        const targetMetres = niceScaleLength(metresPerPx * 80);
        const px = Math.max(24, Math.min(140, Math.round(targetMetres / metresPerPx)));
        scaleLineEl.style.width = `${px}px`;
        scaleLabelEl.textContent = `${targetMetres} m`;
      }
    }
  };

  const syncControlsUI = () => {
    const state = style.getState();
    document.body.classList.toggle('preset-blueprint', state.preset === 'blueprint');
    if (cutEnabledEl) cutEnabledEl.checked = typeof state.cutY === 'number';
    if (cutSliderEl && typeof state.cutY === 'number') cutSliderEl.value = String(state.cutY);
    if (cutValueEl) cutValueEl.textContent = typeof state.cutY === 'number' ? `${state.cutY.toFixed(1)} m` : 'Off';
    if (paperToggleEl) paperToggleEl.checked = state.paperMode;
    if (outlineToggleEl) outlineToggleEl.checked = state.outlineEnabled;
    if (weightSliderEl && typeof state.lineWidth === 'number') weightSliderEl.value = String(state.lineWidth);
    if (weightValueEl && typeof state.lineWidth === 'number') weightValueEl.textContent = `${state.lineWidth.toFixed(2)}px`;
    if (clipXBtn) clipXBtn.classList.toggle('active', verticalClips.some(c => c.axis === 'x'));
    if (clipZBtn) clipZBtn.classList.toggle('active', verticalClips.some(c => c.axis === 'z'));
    for (const btn of document.querySelectorAll('#views button')) {
      btn.classList.toggle('active', btn.dataset.view === activeView.id);
    }
    for (const btn of document.querySelectorAll('#presets button')) {
      btn.classList.toggle('active', btn.dataset.preset === state.preset);
    }
    updateTitleBlock();
  };

  const applyView = (view, { overrideCut } = {}) => {
    activeView = view;
    if (controls) {
      controls.dispose();
      controls = null;
    }
    if (view.kind === 'scene') {
      activeCamera = null;
      player.setViewCamera(undefined);
    } else {
      activeCamera = createCameraForView(view, width, height);
      player.setViewCamera(activeCamera);
      controls = new OrbitControls(activeCamera, canvas);
      controls.target.set(view.look[0], view.look[1], view.look[2]);
      if (view.id === 'plan') {
        controls.enableRotate = false;
        controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
      }
      controls.update();
      controls.addEventListener('change', scheduleDraw);
    }

    const cutHeight = overrideCut !== undefined ? overrideCut : view.cut;
    style.setCutHeight(cutHeight);
    verticalClips = (view.clip ?? []).map((spec, idx) => ({ ...spec, axis: idx === 0 ? 'x' : 'z' }));
    style.setClipPlanes(verticalClips);
    syncControlsUI();
    syncHash();
    player.redraw();
    updateTitleBlock();
  };

  const viewsContainer = document.getElementById('views');
  if (viewsContainer) {
    for (const view of views) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = view.label;
      btn.dataset.view = view.id;
      btn.addEventListener('click', () => applyView(view));
      viewsContainer.appendChild(btn);
    }
  }

  const presetsContainer = document.getElementById('presets');
  if (presetsContainer) {
    for (const id of DRAWING_PRESET_NAMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = DRAWING_PRESETS[id].label;
      btn.dataset.preset = id;
      btn.addEventListener('click', () => {
        style.setPreset(id);
        syncControlsUI();
        syncHash();
        scheduleDraw();
      });
      presetsContainer.appendChild(btn);
    }
  }

  cutEnabledEl?.addEventListener('change', () => {
    if (cutEnabledEl.checked) {
      const fallback = Number(cutSliderEl?.value) || Number((bounds.min.y + (bounds.max.y - bounds.min.y) * 0.45).toFixed(1));
      style.setCutHeight(fallback);
    } else {
      style.setCutHeight(null);
    }
    syncControlsUI();
    syncHash();
    scheduleDraw();
  });

  cutSliderEl?.addEventListener('input', () => {
    const val = Number(cutSliderEl.value);
    style.setCutHeight(val);
    syncControlsUI();
    syncHash();
    scheduleDraw();
  });

  const toggleVerticalClip = (axis, normal) => {
    const existing = verticalClips.findIndex(c => c.axis === axis);
    if (existing >= 0) verticalClips.splice(existing, 1);
    else verticalClips.push({ axis, normal, through: [center.x, center.y, center.z] });
    style.setClipPlanes(verticalClips);
    syncControlsUI();
    scheduleDraw();
  };

  clipXBtn?.addEventListener('click', () => toggleVerticalClip('x', [-1, 0, 0]));
  clipZBtn?.addEventListener('click', () => toggleVerticalClip('z', [0, 0, -1]));
  document.getElementById('clip-clear')?.addEventListener('click', () => {
    verticalClips = [];
    style.setClipPlanes([]);
    syncControlsUI();
    scheduleDraw();
  });

  paperToggleEl?.addEventListener('change', () => {
    style.setPaperMode(paperToggleEl.checked);
    syncControlsUI();
    syncHash();
    scheduleDraw();
  });

  outlineToggleEl?.addEventListener('change', () => {
    style.setOutlineEnabled(outlineToggleEl.checked);
    syncControlsUI();
    syncHash();
    scheduleDraw();
  });

  weightSliderEl?.addEventListener('input', () => {
    style.setLineWidth(Number(weightSliderEl.value));
    syncControlsUI();
    scheduleDraw();
  });

  document.getElementById('export-png')?.addEventListener('click', () => {
    player.redraw();
    const link = document.createElement('a');
    link.download = `${serverConfig.sceneName || 'drawing'}-${activeView.id}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  const explicitCut = hashState.cut !== undefined
    ? hashState.cut
    : (serverConfig.cut !== undefined ? serverConfig.cut : undefined);
  applyView(activeView, { overrideCut: explicitCut !== undefined ? explicitCut : activeView.cut });

  const onResize = () => {
    ({ width, height } = applyViewportSize());
    if (activeCamera) updateCameraAspect(activeCamera, activeView, width, height);
    scheduleDraw();
  };
  window.addEventListener('resize', onResize);

  if (shotsParam) {
    const requested = shotsParam === 'all'
      ? views.map(v => v.id)
      : shotsParam.split(',').map(s => s.trim()).filter(Boolean);
    const post = async (path, body) => {
      const res = await fetch(`/shot/${path}`, { method: 'POST', body });
      if (!res.ok) throw new Error(`Shot upload failed (${res.status})`);
    };
    for (const id of requested) {
      const targetView = views.find(v => v.id === id) ?? activeView;
      const cutOverride = explicitCut !== undefined ? explicitCut : targetView.cut;
      applyView(targetView, { overrideCut: cutOverride });
      if (payload.builders) await waitForSceneReady(player.adapter.scene, 4000);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      player.redraw();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error(`Canvas capture failed for view "${targetView.id}"`);
      await post(`${targetView.id}.png`, blob);
    }
    await post('done');
    return;
  }

  const events = new EventSource('/events');
  events.addEventListener('message', () => location.reload());
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    events.close();
    window.removeEventListener('resize', onResize);
    controls?.dispose();
    detachTiles();
    player.dispose();
    renderer.dispose();
    webgl.dispose();
  });
}

start(document.querySelector('canvas')).catch(error => {
  const statusEl = document.getElementById('status');
  if (statusEl) {
    statusEl.classList.remove('hidden');
    statusEl.textContent = error.message;
  }
  console.error(error);
});
