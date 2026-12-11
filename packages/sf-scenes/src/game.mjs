import { evaluateFrame, fromStorageGraph } from '@vim3d/core';
import { Vim3DPlayer, Vim3DThreeScene, Vim3DViewControls } from '@vim3d/threejs';
import { ElevationSources } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@vim3d/tiles/esm/three.js';
import { Color, Group, Vector3, WebGLRenderer } from 'three';
import { createCityDriveWorld } from './city-drive-world.mjs';
import { advanceDrive, bridgeSurface, CAR_CAMERAS, seatCityDrive } from './driving.mjs';
import { createMinimap } from './game-minimap.mjs';
import { citySurface } from './game-surface.mjs';
import { CarAsset, PLAYER_CAR, carDriverEye } from './vehicles/car-asset.mjs';
import { createCarVisual } from './vehicles/car-visual.mjs';
import { createCityDriveSeating } from './driving.mjs';
import { attachCarCustomizer } from './game-car-customizer.mjs';

const canvas = document.querySelector('#world');
const ride = document.querySelector('#ride');
const camera = document.querySelector('#camera');
const reset = document.querySelector('#reset');
const message = document.querySelector('#message');
const speed = document.querySelector('#speed');
const help = document.querySelector('#help');
const tiles = document.querySelector('#tiles');

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  return result.value;
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}: ${response.status}`);
  return response.json();
}

function notice(text = '') {
  message.textContent = text;
  message.hidden = !text;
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
  const [payload, { route, rig, streaming }] = await Promise.all([json('/scene.json'), json('/game.json')]);
  if ('diagnostics' in payload) value(payload);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  const elevation = new ElevationSources();
  const scene = value(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(scene, { signal: AbortSignal.timeout(45_000) });

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const player = new Vim3DPlayer(scene, {
    renderer, loop: true, camera: payload.view?.camera, shadows: false, ambientOcclusion: false,
    onDiagnostics: diagnostics => notice(diagnostics.map(({ message }) => message).join('\n')),
  });
  const background = payload.view?.backgroundColor;
  if (background) player.adapter.scene.background = new Color(...background);
  value(player.renderFrame(0));
  const { root, adapter } = makeCar(rig);
  const driverCamera = adapter.getCamera('/obj/car-driver');
  const openDriverEye = driverCamera.position.toArray();
  const asset = new CarAsset(PLAYER_CAR);
  const car = createCarVisual(asset);
  root.add(car.root);
  let seatCar = seatCityDrive;
  let lastTrafficFrame;
  player.adapter.scene.add(root);
  const controls = new Vim3DViewControls(player, canvas, { preset: 'game', keyTarget: window, enabled: false });
  const world = route.city ? createCityDriveWorld(player.adapter.scene, {
    ...streaming, onChange: () => player.redraw(), onError: error => notice(String(error)),
  }) : undefined;
  const surface = world?.surfaceAt ?? (route.bridge ? bridgeSurface(route.bridge) : citySurface(player.adapter));
  const minimap = createMinimap(document.querySelector('#minimap'), {
    span: world ? Math.min(480, streaming.radius * 2) : undefined,
  });
  let state, request, last, chassis;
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
    pressed.clear();
    drawCar();
  }

  function selectCamera() {
    const choice = adapter.getCamera(`/obj/car-${camera.value}`);
    if (!route.bridge) {
      choice.far = world ? streaming.radius + 320 : 650;
      choice.updateProjectionMatrix();
    }
    player.setViewCamera(choice);
    drawCar();
  }

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);
    player.redraw();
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
        }, elapsed, surface);
      }
      const previous = chassis;
      if (world) {
        state.y = surface(state.x, state.z) ?? state.y;
        chassis = seatCar(state, chassis, elapsed, surface);
      }
      if (streaming?.traffic || moving || (chassis && (previous.y !== chassis.y
        || previous.pitch !== chassis.pitch || previous.roll !== chassis.roll))) drawCar();
    }
    request = requestAnimationFrame(tick);
  }

  function changeMode() {
    const driving = ride.value === 'coastal-convertible';
    minimap.resetTrail();
    if (request !== undefined) cancelAnimationFrame(request);
    request = undefined;
    last = undefined;
    pressed.clear();
    controls.setEnabled(!driving);
    camera.disabled = reset.disabled = !driving;
    root.visible = driving;
    customizer.hidden = !driving;
    document.querySelector('#speedometer').hidden = !driving;
    help.textContent = driving ? 'WASD or arrows · Space brakes · 1–5 cameras · R resets'
      : 'WASD flies · Drag to orbit · Scroll to zoom';
    if (driving) {
      controls.reset();
      player.pause();
      if (!state) resetCar();
      selectCamera();
      request = requestAnimationFrame(tick);
    } else {
      player.setViewCamera(undefined);
      player.redraw();
      player.play();
    }
  }

  const events = new AbortController();
  const { signal } = events;
  for (const type of ['pointerdown', 'pointermove', 'wheel']) {
    canvas.addEventListener(type, event => {
      if (ride.value === 'coastal-convertible') event.stopImmediatePropagation();
    }, { capture: true, signal });
  }
  addEventListener('keydown', event => {
    if (ride.value !== 'coastal-convertible' || event.altKey || event.ctrlKey || event.metaKey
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

  const customizer = attachCarCustomizer(tiles, asset, ({ spec }) => {
    car.sync();
    driverCamera.position.fromArray(carDriverEye(spec) ?? openDriverEye);
    driverCamera.updateMatrix();
    seatCar = createCityDriveSeating(spec.body);
    if (world) chassis = seatCar(state, undefined, 0, surface);
    drawCar();
  }, signal);
  const point = new Vector3(), direction = new Vector3();
  if (world) tiles.hidden = false;
  player.addRenderHook({ beforeRender() {
    const active = player.getRenderCamera();
    if (!active) return;
    active.getWorldPosition(point);
    if (world) {
      world.update(point.x, point.z);
      const now = performance.now();
      world.animateTraffic(point.x, point.z, lastTrafficFrame === undefined ? 0 : (now - lastTrafficFrame) / 1000,
        root.visible ? state : undefined);
      lastTrafficFrame = now;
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
    if (request !== undefined) cancelAnimationFrame(request);
    events.abort();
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
