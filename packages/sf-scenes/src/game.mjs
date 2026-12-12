import { evaluateFrame, fromStorageGraph } from '@vim3d/core';
import { Vim3DPlayer, Vim3DThreeScene, Vim3DViewControls } from '@vim3d/threejs';
import { ElevationSources } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@vim3d/tiles/esm/three.js';
import { Color, Group, Vector3, WebGLRenderer } from 'three';
import { cityDriveHorizon } from './city-drive-config.mjs';
import { createCityDriveWorld } from './city-drive-world.mjs';
import {
  advanceDrive,
  bridgeSurface,
  CAR_CAMERAS,
  createCityDriveSeating,
  DEFAULT_DRIVE_PARAMS,
  DRIVE_PARAM_SPECS,
  normalizeDriveParams,
  seatCityDrive,
} from './driving.mjs';
import { createFogStage, fogRequested, mountFogDrive } from './game-fog.mjs';
import { createMinimap } from './game-minimap.mjs';
import { mountGamePalette, paletteShortcutLabel } from './game-palette.jsx';
import { citySurface } from './game-surface.mjs';
import { CarAsset, PLAYER_CAR, carDriverEye } from './vehicles/car-asset.mjs';
import { createCarVisual } from './vehicles/car-visual.mjs';
import { attachCarCustomizer } from './game-car-customizer.mjs';
import { attachCarLights } from './game-car-lights.mjs';
import { attachTimeOfDay } from './game-time-of-day.mjs';

const STORAGE_KEY = 'vim3d-sf-drive-params:v1';

const canvas = document.querySelector('#world');
const ride = document.querySelector('#ride');
const camera = document.querySelector('#camera');
const reset = document.querySelector('#reset');
const teleportBtn = document.querySelector('#teleport-btn');
const tuning = document.querySelector('#tuning');
const tuningFields = document.querySelector('#tuning-fields');
const tuningReset = document.querySelector('#tuning-reset');
const paletteRoot = document.querySelector('#palette-root');
const message = document.querySelector('#message');
const speed = document.querySelector('#speed');
const help = document.querySelector('#help');
const tiles = document.querySelector('#tiles');
const carLightsRow = document.querySelector('#car-lights');

let noticeTimer;

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  return result.value;
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}: ${response.status}`);
  return response.json();
}

function notice(text = '', autoClearMs = 0) {
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = undefined;
  message.textContent = text;
  message.hidden = !text;
  if (text && autoClearMs > 0) {
    noticeTimer = setTimeout(() => {
      message.textContent = '';
      message.hidden = true;
    }, autoClearMs);
  }
}

function loadDriveParams() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeDriveParams(JSON.parse(raw)) : { ...DEFAULT_DRIVE_PARAMS };
  } catch {
    return { ...DEFAULT_DRIVE_PARAMS };
  }
}

function saveDriveParams(params) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function formatParamValue(spec, val) {
  const scaled = val * spec.scale;
  const text = Number.isInteger(spec.step * spec.scale)
    ? String(Math.round(scaled))
    : scaled.toFixed(spec.step < 0.1 ? 2 : 1);
  return spec.unit ? `${text} ${spec.unit}` : text;
}

function makeCar(graph) {
  const rig = value(fromStorageGraph(graph));
  const frame = value(evaluateFrame(rig, 0));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(frame);
  const root = new Group();
  for (const { path, parent } of frame.objects) {
    if (parent !== '/obj/car-rig') continue;
    const object = adapter.getObject(path);
    object.matrixWorldAutoUpdate = true;
    root.add(object);
  }
  return { root, adapter };
}

async function start() {
  const [payload, setup] = await Promise.all([json('/scene.json'), json('/game.json')]);
  const { route, rig, streaming, timeOfDay: timeSetup } = setup;
  // Fly for Fog's renderer draws the city drive when asked for; the game's own WebGL renderer draws everything else.
  const stage = fogRequested(setup, location.search) ? createFogStage(canvas) : undefined;
  if ('diagnostics' in payload) value(payload);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  const elevation = new ElevationSources();
  const scene = value(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(scene, { signal: AbortSignal.timeout(45_000) });

  const renderer = stage?.renderer ?? new WebGLRenderer({ canvas, antialias: true, stencil: Boolean(route.city) });
  const player = new Vim3DPlayer(scene, {
    renderer: stage ?? renderer, loop: true, camera: payload.view?.camera, shadows: false, ambientOcclusion: false,
    onDiagnostics: diagnostics => notice(diagnostics.map(({ message }) => message).join('\n')),
  });
  const background = payload.view?.backgroundColor;
  if (background && !stage) player.adapter.scene.background = new Color(...background);
  value(player.renderFrame(0));
  const { root, adapter } = makeCar(rig);
  const driverCamera = adapter.getCamera('/obj/car-driver');
  const openDriverEye = driverCamera.position.toArray();
  const defaultDriverFov = driverCamera.fov;
  const asset = new CarAsset(PLAYER_CAR);
  const car = createCarVisual(asset);
  root.add(car.root);
  let seatCar = seatCityDrive;
  let lastTrafficFrame;
  player.adapter.scene.add(root);
  const controls = new Vim3DViewControls(player, canvas, { preset: 'game', keyTarget: window, enabled: false });
  const fog = stage ? await mountFogDrive(player, stage, {
    streaming, notice: text => notice(String(text)), onProgress: text => notice(text),
  }) : undefined;
  const world = fog?.world ?? (route.city ? createCityDriveWorld(player.adapter.scene, {
    ...streaming, onChange: () => player.redraw(), onError: error => notice(String(error)),
  }) : undefined);
  const surface = fog?.surfaceAt ?? world?.surfaceAt ?? (route.bridge ? bridgeSurface(route.bridge) : citySurface(player.adapter));
  const minimap = createMinimap(document.querySelector('#minimap'), {
    span: world ? Math.min(480, streaming.radius * 2) : undefined,
  });

  const shortcutText = paletteShortcutLabel();
  teleportBtn.textContent = `${route.city ? 'Teleport' : 'Commands'} ${shortcutText}`;

  let driveParams = loadDriveParams();
  const paramControls = new Map();
  for (const spec of DRIVE_PARAM_SPECS) {
    const row = document.createElement('label');
    row.className = 'tuning-row';
    const name = document.createElement('span');
    name.textContent = spec.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(driveParams[spec.key]);
    input.setAttribute('aria-label', spec.label);
    const out = document.createElement('output');
    out.textContent = formatParamValue(spec, driveParams[spec.key]);
    input.addEventListener('input', () => {
      driveParams = normalizeDriveParams({ ...driveParams, [spec.key]: Number(input.value) });
      out.textContent = formatParamValue(spec, driveParams[spec.key]);
      saveDriveParams(driveParams);
    });
    input.addEventListener('change', () => input.blur());
    row.append(name, input, out);
    tuningFields.append(row);
    paramControls.set(spec.key, { spec, input, out });
  }

  function resetTuning() {
    driveParams = { ...DEFAULT_DRIVE_PARAMS };
    for (const { spec, input, out } of paramControls.values()) {
      input.value = String(driveParams[spec.key]);
      out.textContent = formatParamValue(spec, driveParams[spec.key]);
    }
    saveDriveParams(driveParams);
  }

  let state, request, last, chassis;
  let paletteOpen = false;
  const pressed = new Set();
  const motion = {
    KeyW: 'forward', ArrowUp: 'forward', KeyS: 'reverse', ArrowDown: 'reverse',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'brake',
  };
  for (const { id, label } of CAR_CAMERAS) camera.add(new Option(label, id));

  function drawCar() {
    root.position.set(state.x, chassis?.y ?? state.y, state.z);
    root.rotation.set(chassis?.pitch ?? 0, state.yaw, chassis?.roll ?? 0, 'YXZ');
    root.updateMatrixWorld(true);
    speed.value = Math.round(Math.abs(state.speed) * 2.23694);
    player.redraw();
  }

  function resetCar() {
    minimap.resetTrail();
    state = { ...route.spawn, speed: 0, steering: 0 };
    state.y = surface(state.x, state.z) ?? state.y;
    if (world) chassis = seatCar(state, undefined, 0, surface);
    car.resetSuspension();
    car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, 0);
    pressed.clear();
    drawCar();
  }

  function teleportTo(destination) {
    if (!destination?.scene) return;
    const { x, z, yaw = 0 } = destination.scene;
    const groundY = surface(x, z) ?? 0;
    minimap.resetTrail();
    pressed.clear();
    if (ride.value === 'coastal-convertible') {
      state = { x, y: groundY, z, yaw, speed: 0, steering: 0 };
      if (world) {
        world.update(x, z);
        chassis = seatCar(state, undefined, 0, surface);
      }
      car.resetSuspension();
      car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, 0);
      drawCar();
    } else {
      const altitude = Math.max(groundY + 70, 80);
      controls.setView({
        position: [x - Math.sin(yaw) * 90, altitude, z - Math.cos(yaw) * 90],
        target: [x, groundY + 12, z],
      });
      if (world) world.update(x, z);
    }
    notice(`Teleported to ${destination.label}`, 3000);
  }

  function selectCamera() {
    const choice = adapter.getCamera(`/obj/car-${camera.value}`);
    if (!route.bridge && !world) {
      choice.far = 650;
      choice.updateProjectionMatrix();
    }
    player.setViewCamera(choice);
    drawCar();
  }

  function resize() {
    if (stage) stage.resize();
    else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);
    }
    player.redraw();
  }

  // The fog drifts, the sea swells and the light moves on their own, so through Fly for Fog every frame is drawn.
  let drift;
  function flyThroughFog() {
    if (!document.hidden) player.redraw();
    drift = requestAnimationFrame(flyThroughFog);
  }

  function tick(now) {
    const elapsed = last === undefined ? 0 : (now - last) / 1000;
    last = now;
    const held = action => [...pressed].some(code => motion[code] === action);
    if (!document.hidden) {
      const moving = pressed.size || state.speed || state.steering;
      if (moving) {
        state = advanceDrive(state, {
          throttle: Number(held('forward')) - Number(held('reverse')),
          steer: Number(held('left')) - Number(held('right')),
          brake: held('brake'),
        }, elapsed, surface, driveParams);
      }
      const previous = chassis;
      if (world) {
        state.y = surface(state.x, state.z) ?? state.y;
        chassis = seatCar(state, chassis, elapsed, surface);
      }
      const suspensionMoved = car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, elapsed);
      if (fog || streaming?.traffic || moving || suspensionMoved || (chassis && (previous.y !== chassis.y
        || previous.pitch !== chassis.pitch || previous.roll !== chassis.roll))) drawCar();
    }
    request = requestAnimationFrame(tick);
  }

  function changeMode() {
    const driving = ride.value === 'coastal-convertible';
    minimap.resetTrail();
    if (request !== undefined) cancelAnimationFrame(request);
    if (drift !== undefined) cancelAnimationFrame(drift);
    request = drift = undefined;
    last = undefined;
    pressed.clear();
    controls.setEnabled(!driving && !paletteOpen);
    camera.disabled = reset.disabled = !driving;
    tuning.hidden = !driving;
    root.visible = driving;
    customizer.hidden = !driving;
    carLightsRow.hidden = !driving;
    document.querySelector('#speedometer').hidden = !driving;
    help.textContent = driving
      ? `WASD or arrows · Space brakes · 1–5 cameras · R resets · ${shortcutText} teleport`
      : `WASD flies · Drag to orbit · Scroll to zoom · ${shortcutText} teleport`;
    if (driving) {
      controls.reset();
      player.pause();
      if (!state) resetCar();
      selectCamera();
      request = requestAnimationFrame(tick);
    } else {
      player.setViewCamera(undefined);
      player.redraw();
      if (fog) drift = requestAnimationFrame(flyThroughFog);
      else player.play();
    }
  }

  const palette = mountGamePalette(paletteRoot, {
    city: Boolean(route.city),
    timeOfDay: Boolean(scene.world?.origin),
    onTeleport: teleportTo,
    onAction(action, payloadValue) {
      if (action === 'reset-car') {
        if (ride.value === 'coastal-convertible') resetCar();
      } else if (action === 'toggle-mode') {
        ride.value = ride.value === 'coastal-convertible' ? 'fly' : 'coastal-convertible';
        changeMode();
      } else if (action === 'reset-tuning') {
        resetTuning();
        notice('Steering & tuning restored to defaults', 2500);
      } else if (action === 'select-camera' && payloadValue) {
        if (ride.value !== 'coastal-convertible') {
          ride.value = 'coastal-convertible';
          changeMode();
        }
        camera.value = payloadValue;
        selectCamera();
      } else if (action === 'time-preset' && payloadValue) {
        timeOfDay?.setPreset(payloadValue);
      } else if (action === 'toggle-time-cycle') {
        timeOfDay?.toggleCycle();
      } else if (action === 'toggle-car-light' && payloadValue) {
        carLights.toggle(payloadValue);
      }
    },
    onOpenChange(isOpen) {
      paletteOpen = isOpen;
      pressed.clear();
      controls.setEnabled(ride.value !== 'coastal-convertible' && !isOpen);
    },
  });

  const events = new AbortController();
  const { signal } = events;
  const carLights = attachCarLights(carLightsRow, car, { signal, onChange: () => player.redraw() });
  const timeOfDay = attachTimeOfDay(document.querySelector('#time-of-day'), player, scene, {
    time: timeSetup?.time, signal, onDaylight: daylight => {
      world?.setDaylight(daylight);
      carLights.setDaylight(daylight);
    },
  });
  for (const type of ['pointerdown', 'pointermove', 'wheel']) {
    canvas.addEventListener(type, event => {
      if (ride.value === 'coastal-convertible') event.stopImmediatePropagation();
    }, { capture: true, signal });
  }
  addEventListener('keydown', event => {
    if (paletteOpen || ride.value !== 'coastal-convertible' || event.altKey || event.ctrlKey || event.metaKey
      || event.target.closest?.('select, button, input, textarea')) return;
    if (motion[event.code]) {
      event.preventDefault();
      pressed.add(event.code);
    } else if (!event.repeat && /^Digit[1-5]$/.test(event.code)) {
      camera.value = CAR_CAMERAS[Number(event.code.at(-1)) - 1].id;
      selectCamera();
    } else if (event.code === 'KeyR' && !event.repeat) {
      resetCar();
    }
  }, { signal });
  addEventListener('keyup', event => pressed.delete(event.code), { signal });
  addEventListener('blur', () => pressed.clear(), { signal });
  document.addEventListener('visibilitychange', () => {
    last = undefined;
    lastTrafficFrame = undefined;
    fog?.pause();
    pressed.clear();
  }, { signal });
  addEventListener('resize', resize, { signal });
  ride.addEventListener('change', () => {
    changeMode();
    ride.blur();
  }, { signal });
  camera.addEventListener('change', () => {
    selectCamera();
    camera.blur();
  }, { signal });
  reset.addEventListener('click', () => {
    resetCar();
    reset.blur();
  }, { signal });
  teleportBtn.addEventListener('click', () => {
    palette.open();
    teleportBtn.blur();
  }, { signal });
  tuningReset.addEventListener('click', () => {
    resetTuning();
    tuningReset.blur();
  }, { signal });

  const customizer = attachCarCustomizer(tiles, asset, ({ spec }) => {
    car.sync();
    driverCamera.position.fromArray(carDriverEye(spec) ?? openDriverEye);
    driverCamera.fov = spec.body.driverFovy ?? defaultDriverFov;
    driverCamera.updateProjectionMatrix();
    driverCamera.updateMatrix();
    seatCar = createCityDriveSeating(spec.body);
    if (world) chassis = seatCar(state, undefined, 0, surface);
    car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, 0);
    drawCar();
  }, signal);
  const point = new Vector3(), direction = new Vector3();
  if (world) tiles.hidden = false;
  player.addRenderHook({ beforeRender() {
    const active = player.getRenderCamera();
    if (!active) return;
    active.getWorldPosition(point);
    if (world && active.far !== cityDriveHorizon.cameraFar) {
      active.far = cityDriveHorizon.cameraFar;
      active.updateProjectionMatrix();
    }
    if (fog) {
      fog.frame(active, {
        epochMs: timeOfDay?.epochMs ?? Date.now(), car: root.visible ? state : undefined,
        focus: root.visible ? root.position : controls.getTarget(),
      });
    } else if (world) {
      world.update(point.x, point.z);
      world.updateLandmarks(point.x, point.z);
      const now = performance.now();
      world.animateTraffic(point.x, point.z, lastTrafficFrame === undefined ? 0 : (now - lastTrafficFrame) / 1000,
        root.visible ? state : undefined);
      lastTrafficFrame = now;
    }
    if (world) {
      const { loaded, pending, degraded } = world.status;
      tiles.textContent = `${loaded} tiles · ${streaming.radius} m${pending ? ` · loading ${pending}` : ''}`
        + (degraded ? ` · ${degraded} partial` : '');
    }
    if (ride.value === 'coastal-convertible' && !state) return;
    active.getWorldDirection(direction);
    if (Math.hypot(direction.x, direction.z) < 1e-6) {
      direction.setFromMatrixColumn(active.matrixWorld, 1);
    }
    minimap.draw(root.visible ? state : { x: point.x, z: point.z, yaw: Math.atan2(direction.x, direction.z) },
      route.spawn, world?.minimapTiles(), renderer.getPixelRatio());
  } });
  notice();
  // Will's golden hour is what the fog is for, so it starts at sunset unless the viewer chose an hour.
  if (fog && !timeSetup?.time) timeOfDay?.setPreset('sunset');
  resize();
  changeMode();
  if (!route.bridge && !world) player.addRenderHook({ beforeRender() {
    if (!state || !root.visible || state.speed) return;
    const y = surface(state.x, state.z);
    if (y === undefined || y === state.y) return;
    root.position.y = state.y = y;
    root.updateMatrixWorld(true);
  } });
  const detachTiles = attachTileBuilders(player, scene, builders, { signal, onError: error => notice(String(error)) });
  addEventListener('pagehide', event => {
    if (event.persisted) return;
    if (noticeTimer) clearTimeout(noticeTimer);
    if (request !== undefined) cancelAnimationFrame(request);
    if (drift !== undefined) cancelAnimationFrame(drift);
    events.abort();
    palette.dispose();
    detachTiles();
    world?.dispose();
    car.dispose();
    controls.dispose();
    adapter.dispose();
    player.dispose();
    renderer.dispose();
  }, { signal });
}

start().catch(error => notice(error.message));
