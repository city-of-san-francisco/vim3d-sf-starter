import { evaluateFrame, fromStorageGraph } from '@constructive-3d/core';
import { Constructive3DPlayer, Constructive3DThreeScene, Constructive3DViewControls } from '@constructive-3d/threejs';
import { ElevationSources } from '@constructive-3d/tiles';
import { TileBuilders } from '@constructive-3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@constructive-3d/tiles/esm/three.js';
import { Color, Group, Vector3, WebGLRenderer } from 'three';
import { cityDriveHorizon } from './city-drive-config.mjs';
import { createCityDriveWorld } from './city-drive-world.mjs';
import {
  advanceDrive,
  bridgeSurface,
  bridgeWalkingSurface,
  createCityDriveSeating,
  DEFAULT_DRIVE_PARAMS,
  DRIVE_PARAM_SPECS,
  normalizeDriveParams,
  seatCityDrive,
} from './driving.mjs';
import { attachDriveCameraInput, createDriveCameraRig, DRIVE_CAMERAS } from './game-camera.mjs';
import { createFogStage, fogRequested, mountFogDrive } from './game-fog.mjs';
import { advanceJump, jumpCharge, jumpTilt, jumpTricks, launchJump } from './game-jump.mjs';
import { createMinimap } from './game-minimap.mjs';
import { mountGamePalette, paletteShortcutLabel } from './game-palette.jsx';
import { citySurface } from './game-surface.mjs';
import { CarAsset, PLAYER_CAR, carDriverEye, carLabel } from './vehicles/car-asset.mjs';
import { carDoorLayout } from './vehicles/car-doors.mjs';
import { ARCHETYPES, BODY_STYLES } from './vehicles/catalog.mjs';
import { ILLUMINATE_SPRINTER } from './vehicles/laser-rack.mjs';
import { createCarVisual } from './vehicles/car-visual.mjs';
import { attachCarCustomizer } from './game-car-customizer.mjs';
import { attachCarLights } from './game-car-lights.mjs';
import { attachLaserRack } from './game-laser-rack.mjs';
import { attachTimeOfDay } from './game-time-of-day.mjs';
import { carFootprintRadius, carLocal, clearResetPose, createOnFootView, DOOR_SECONDS, doorApproach, doorTransition, exitAt, nearbyVehicle, walkStep } from './game-on-foot.mjs';
import { advanceFixedWaymo, attachWaymoCabin, WAYMO } from './game-waymo.mjs';

const STORAGE_KEY = 'sf-drive-params:v1';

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
const jumpHud = document.querySelector('#jump');
const chargeBar = jumpHud.querySelector('progress');
const jumpStatus = jumpHud.querySelector('span');
const help = document.querySelector('#help');
const tiles = document.querySelector('#tiles');
const carLightsRow = document.querySelector('#car-lights');
const laserRackRow = document.querySelector('#laser-rack');
const vehicleAction = document.querySelector('#vehicle-action');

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
  const adapter = new Constructive3DThreeScene();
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
  const player = new Constructive3DPlayer(scene, {
    renderer, plugins: stage ? [stage.plugin] : [], loop: true, camera: payload.view?.camera, shadows: false, ambientOcclusion: false,
    onDiagnostics: diagnostics => notice(diagnostics.map(({ message }) => message).join('\n')),
  });
  let laserRack;
  const background = payload.view?.backgroundColor;
  if (background && !stage) player.adapter.scene.background = new Color(...background);
  value(player.renderFrame(0));
  const { root, adapter } = makeCar(rig);
  const driverCamera = adapter.getCamera('/obj/car-driver');
  const openDriverEye = driverCamera.position.toArray();
  const defaultDriverFov = driverCamera.fov;
  const asset = new CarAsset({ ...PLAYER_CAR, occupants: false }, { doors: true });
  const car = createCarVisual(asset);
  root.add(car.root);
  const exteriorRig = new Group();
  for (const id of ['chase', 'side', 'overhead']) exteriorRig.add(adapter.getCamera(`/obj/car-${id}`));
  let seatCar = seatCityDrive;
  let lastTrafficFrame;
  player.adapter.scene.add(root, exteriorRig);
  const controls = new Constructive3DViewControls(player, canvas, { preset: 'game', keyTarget: window, enabled: false });
  const fog = stage ? await mountFogDrive(player, stage, {
    streaming, notice: text => notice(String(text)), onProgress: text => notice(text),
  }) : undefined;
  const world = fog?.world ?? (route.city ? createCityDriveWorld(player.adapter.scene, {
    ...streaming, onChange: redrawCity, onError: error => notice(String(error)),
  }) : undefined);
  const surface = fog?.surfaceAt ?? world?.surfaceAt ?? (route.bridge ? bridgeSurface(route.bridge) : citySurface(player.adapter));
  // Beams fly miles past the streamed tiles, so they trace the horizon terrain there too.
  const beamSurface = fog ? surface : world?.groundAt ?? surface;
  const fixedRoad = !world && !route.bridge ? citySurface(player.adapter, { roadOnly: true }) : surface;
  const walkingSurface = route.bridge ? bridgeWalkingSurface(route.bridge) : surface;
  const driveCameras = createDriveCameraRig(walkingSurface);
  const onFoot = createOnFootView(player.adapter.scene, walkingSurface, world ? cityDriveHorizon.cameraFar : route.bridge ? 12000 : 650);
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

  let state, request, last, chassis, walker, transition, autopilot;
  let chargeStarted, chargeReleased, jump;
  let role = 'driver';
  const inGame = () => ride.value === 'coastal-convertible';
  const parked = [];
  const cachedDoors = new Map();
  const tmp = new Vector3();
  let paletteOpen = false;
  const pressed = new Set();
  const motion = {
    KeyW: 'forward', ArrowUp: 'forward', KeyS: 'reverse', ArrowDown: 'reverse',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'run', ShiftRight: 'run',
  };
  for (const { id, label } of DRIVE_CAMERAS) camera.add(new Option(label, id));
  const cameraKeys = new Map(DRIVE_CAMERAS.map(({ id }, index) => [`Digit${index + 1}`, id]));
  const events = new AbortController();
  const { signal } = events;
  const cameraInput = attachDriveCameraInput(canvas, { rig: driveCameras, redraw: () => drawCar(), signal });

  function refreshCameraInput() {
    const game = inGame();
    cameraInput.setMode(game, game && role === 'driver' && !transition && !paletteOpen && camera.value === 'orbit');
  }

  function clearDriveInput() {
    pressed.clear();
    chargeStarted = chargeReleased = undefined;
  }

  function groundPose(pose) {
    const y = surface(pose.x, pose.z);
    if (y === undefined) return undefined;
    return { ...(world ? seatCar({ ...pose, y }, undefined, 0, surface) : { y, pitch: 0, roll: 0 }), surfaceY: y };
  }

  function updateJumpHud(charge) {
    jumpHud.hidden = chargeStarted === undefined && !jump;
    chargeBar.hidden = Boolean(jump);
    chargeBar.value = charge;
    jumpStatus.textContent = jump ? jumpTricks(jump) || 'Airborne · arrows flip' : 'Jump charge';
  }

  function positionCar() {
    const { pitch, roll } = jump ? jumpTilt(jump) : chassis ?? { pitch: 0, roll: 0 };
    root.position.set(state.x, jump?.y ?? chassis?.y ?? state.y, state.z);
    root.rotation.set(pitch, state.yaw, roll, 'YXZ');
    root.updateMatrixWorld(true);
    exteriorRig.position.copy(root.position);
    exteriorRig.rotation.set(chassis?.pitch ?? 0, state.yaw, chassis?.roll ?? 0, 'YXZ');
    exteriorRig.updateMatrixWorld(true);
    speed.value = Math.round(Math.abs(state.speed) * 2.23694);
  }

  function updateDriveCamera(elapsed) {
    if (inGame() && role === 'driver' && !transition) {
      driveCameras.update(camera.value, root.position, state.yaw, asset.model.spec.body, state.y, elapsed);
    }
  }

  function redrawCity() {
    if (state) updateDriveCamera();
    player.redraw();
  }

  function drawCar(elapsed) {
    positionCar();
    updateDriveCamera(elapsed);
    if (!transition) {
      if (role === 'walking') drawWalker(0);
      else drawOccupant(role === 'passenger' ? 'passenger' : 'driver');
    }
    player.redraw();
  }

  function park(options, pose) {
    const parkedAsset = new CarAsset(options);
    const visual = createCarVisual(parkedAsset, { lamps: false });
    player.adapter.scene.add(visual.root);
    const { body } = parkedAsset.model.spec;
    const record = { ...pose, type: options.type, options, visual,
      radius: carFootprintRadius(body), seat: createCityDriveSeating(body) };
    parked.push(record);
    placeParked(record);
    return record;
  }

  function placeParked(record) {
    record.y = surface(record.x, record.z) ?? record.y;
    const { y, pitch, roll } = world ? record.seat(record, undefined, 0, surface) : { y: record.y, pitch: 0, roll: 0 };
    record.visual.root.position.set(record.x, y, record.z);
    record.visual.root.rotation.set(pitch, record.yaw, roll, 'YXZ');
  }

  function unpark(record) {
    parked.splice(parked.indexOf(record), 1);
    record.visual.root.removeFromParent();
    record.visual.dispose();
  }

  const serviceCar = carLocal(route.spawn, route.bridge ? -2.85 : 3.6, 7);
  park({ type: WAYMO, occupants: false }, { ...route.spawn, ...serviceCar });
  const showVan = carLocal(route.spawn, route.bridge ? -2.85 : 3.6, -9);
  park({ type: ILLUMINATE_SPRINTER, occupants: false }, { ...route.spawn, ...showVan });

  function doorSpecs(record) {
    if (record === state) return asset.model.doors;
    if (!cachedDoors.has(record.type)) {
      const { body, rideHeightM = 0 } = ARCHETYPES[record.type];
      cachedDoors.set(record.type, Object.fromEntries(Object.entries(carDoorLayout({ body: BODY_STYLES[body], rideHeightM }))
        .map(([key, door]) => [key, { ...door, centerZ: (door.hinge[2] + door.rear) / 2 }])));
    }
    return cachedDoors.get(record.type);
  }

  function candidate() {
    return nearbyVehicle(walker, [state, ...parked, ...(world?.trafficCars ?? [])], doorSpecs);
  }

  function drawOccupant(side, outside, progress = 1, hop = 0) {
    const spec = asset.model.spec;
    const seat = (side === 'driver' ? spec.seats.find(seat => seat.driver) : spec.seats.find(seat => seat.id === 'front-passenger'))
      ?? spec.seats.find(seat => Math.sign(seat.position[0]) === asset.model.doors[side].side);
    const [x, y, z] = seat.position;
    const { hip, height } = onFoot.draw(progress > 0.48 ? 'sit' : 'walk');
    const scale = spec.body.windows === 'open' ? 1 : Math.min(1, (spec.body.heightM - 0.08) / height);
    car.body.localToWorld(tmp.set(x, Math.max(0.04, y - hip * scale), z));
    onFoot.root.position.set(outside ? outside.x + (tmp.x - outside.x) * progress : tmp.x,
      outside ? outside.y + (tmp.y - outside.y) * progress + hop : tmp.y,
      outside ? outside.z + (tmp.z - outside.z) * progress : tmp.z);
    onFoot.root.rotation.set(jump ? root.rotation.x : 0, state.yaw + (seat.yawDeg ?? 0) * Math.PI / 180
      - (1 - progress) * asset.model.doors[side].side * Math.PI / 2, jump ? root.rotation.z : 0, 'YXZ');
    onFoot.root.scale.y = 1 + (scale - 1) * progress;
    onFoot.root.visible = inGame() && (Boolean(transition) || role !== 'passenger' && !['driver', 'hood'].includes(camera.value));
  }

  function setCarModel(model) {
    const { spec } = model;
    driveCameras.resetFollow();
    car.sync();
    laserRack?.setVehicle(model);
    driverCamera.position.fromArray(carDriverEye(spec) ?? openDriverEye);
    driverCamera.fov = spec.body.driverFovy ?? defaultDriverFov;
    driverCamera.updateProjectionMatrix();
    driverCamera.updateMatrix();
    cabin.fit(spec);
    seatCar = createCityDriveSeating(spec.body);
    if (world) chassis = seatCar(state, undefined, 0, surface);
    car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, 0);
    positionCar();
  }

  function changeVehicle(record) {
    if (record === state) return true;
    if (!record.visual && !world?.claimTrafficCar(record)) return false;
    park(asset.options, { ...state });
    if (record.visual) unpark(record);
    const { x, z, yaw } = record;
    state = { x, z, yaw, y: surface(x, z) ?? record.y ?? 0, speed: 0, steering: 0 };
    setCarModel(asset.configure({ ...record.options, type: record.type, occupants: false }, { replace: true }));
    customizer.refresh();
    return true;
  }

  function interact() {
    if (transition || jump) return;
    const entering = role === 'walking';
    let side, point, record = state;
    if (entering) {
      const near = candidate();
      if (!near || !changeVehicle(near.vehicle)) return;
      ({ vehicle: record, side } = near);
      point = doorApproach(state, asset.model.doors[side]);
      point.y = walkingSurface(point.x, point.z) ?? state.y;
    } else {
      if (role === 'driver' && Math.abs(state.speed) > 1.5) {
        notice('Stop the car before getting out.', 1800);
        return;
      }
      const exit = exitAt(state, asset.model.doors, role === 'passenger' ? 'passenger' : 'driver', walkingSurface);
      if (!exit) {
        notice('There is no room to get out here.', 1800);
        return;
      }
      ({ side, point } = exit);
    }
    const outside = { ...point, yaw: state.yaw, travel: 0 };
    state.speed = state.steering = 0;
    clearDriveInput();
    transition = { entering, side, outside, elapsed: 0, record, start: entering ? walker : outside };
    if (!entering) onFoot.follow(outside);
    player.setViewCamera(onFoot.camera);
    refreshRole();
  }

  function finishTransition() {
    const { entering, side, outside, record } = transition;
    transition = undefined;
    if (!entering) {
      role = 'walking';
      walker = outside;
      autopilot = undefined;
    } else if (side === 'passenger' && asset.model.spec.archetype === WAYMO) {
      role = 'passenger';
      autopilot = world?.createAutopilot(record, surface);
    } else role = 'driver';
    selectCamera();
  }

  function takeWheel() {
    if (role !== 'passenger' || transition || !inGame()) return;
    role = 'driver';
    autopilot = undefined;
    camera.value = 'driver';
    selectCamera();
  }

  function abortTransition() {
    if (!transition) return;
    car.setDoor(transition.side, 0);
    transition = undefined;
  }

  function resetCar() {
    const pose = clearResetPose(route.spawn, carFootprintRadius(asset.model.spec.body), parked, surface);
    if (!pose) {
      notice('There is no room to reset near the starting point.', 1800);
      return;
    }
    abortTransition();
    minimap.resetTrail();
    state = { ...pose, speed: 0, steering: 0 };
    if (world) chassis = seatCar(state, undefined, 0, surface);
    car.resetSuspension();
    car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, 0);
    clearDriveInput();
    jump = undefined;
    autopilot = undefined;
    role = 'driver';
    selectCamera();
  }

  function teleportTo(destination) {
    if (!destination?.scene) return;
    const { x, z, yaw = 0 } = destination.scene;
    const groundY = surface(x, z) ?? 0;
    minimap.resetTrail();
    clearDriveInput();
    if (inGame()) {
      abortTransition();
      if (role === 'walking') {
        walker = { x, y: walkingSurface(x, z) ?? groundY, z, yaw, travel: 0 };
        onFoot.follow(walker);
        world?.update(x, z);
        selectCamera();
        notice(`Teleported to ${destination.label}`, 3000);
        return;
      }
      state = { x, y: groundY, z, yaw, speed: 0, steering: 0 };
      driveCameras.resetFollow();
      jump = undefined;
      updateJumpHud(0);
      if (role === 'passenger') autopilot = world?.createAutopilot(state, surface);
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
    driveCameras.resetFollow();
    refreshRole();
    const choice = transition || role === 'walking' ? onFoot.camera : role === 'passenger' ? cabin.camera
      : driveCameras.get(camera.value) ?? adapter.getCamera(`/obj/car-${camera.value}`);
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
    for (const view of [onFoot.camera, cabin.camera]) {
      view.aspect = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
      view.updateProjectionMatrix();
    }
    const quarter = driveCameras.get('rear-quarter');
    quarter.aspect = player.getViewportAspect() ?? quarter.aspect;
    quarter.updateProjectionMatrix();
    if (state && camera.value === 'rear-quarter') updateDriveCamera();
    player.redraw();
  }

  // The fog drifts, the sea swells and the light moves on their own, so through Fly for Fog every frame is drawn.
  let drift;
  function flyThroughFog() {
    if (!document.hidden) player.redraw();
    drift = requestAnimationFrame(flyThroughFog);
  }

  function tick(now) {
    const frameSeconds = last === undefined ? 0 : (now - last) / 1000;
    const elapsed = Math.min(0.08, frameSeconds);
    last = now;
    const held = action => [...pressed].some(code => motion[code] === action);
    if (!document.hidden) {
      const charge = chargeStarted === undefined ? 0 : jumpCharge(((chargeReleased ?? now) - chargeStarted) / 1000);
      const jumping = Boolean(jump) || chargeStarted !== undefined || !jumpHud.hidden;
      let landed = false;
      const moving = pressed.size || state.speed || state.steering;
      if (transition) {
        transition.elapsed += Math.min(DOOR_SECONDS / 2, frameSeconds);
      } else if (role === 'walking') {
        walker = walkStep(walker, {
          forward: Number(held('forward')) - Number(held('reverse')),
          turn: Number(held('left')) - Number(held('right')),
          run: held('run'),
        }, elapsed, walkingSurface);
      } else if (role === 'passenger') {
        state = autopilot ? autopilot(state, elapsed) : advanceFixedWaymo(state, elapsed, fixedRoad);
      } else if (jump) {
        const frame = advanceJump(state, jump, {
          pitch: Number(pressed.has('ArrowUp')) - Number(pressed.has('ArrowDown')),
          roll: Number(pressed.has('ArrowRight')) - Number(pressed.has('ArrowLeft')),
        }, elapsed, groundPose);
        state = frame.state;
        if (frame.landed) {
          const tricks = jumpTricks(frame.jump);
          if (tricks) notice(tricks, 1800);
          chassis = world ? frame.ground : undefined;
          jump = undefined;
          landed = true;
        } else jump = frame.jump;
      } else if (chargeReleased !== undefined) {
        jump = launchJump({ ...(chassis ?? { y: state.y, pitch: 0, roll: 0 }), surfaceY: state.y }, charge);
        state = { ...state, steering: 0 };
        chargeStarted = chargeReleased = undefined;
        car.resetSuspension();
      } else if (moving) {
        state = advanceDrive(state, {
          throttle: Number(held('forward')) - Number(held('reverse')),
          steer: Number(held('left')) - Number(held('right')),
        }, elapsed, surface, driveParams);
      }
      const previous = chassis;
      if (world && !jump && !landed) {
        state.y = surface(state.x, state.z) ?? state.y;
        chassis = seatCar(state, chassis, elapsed, surface);
      }
      const suspensionMoved = car.updateSuspension(chassis ?? { y: state.y, pitch: 0, roll: 0 }, elapsed);
      if (chargeStarted !== undefined) car.body.position.y -= 0.09 * charge;
      if (jumping) updateJumpHud(charge);
      if (transition) {
        const { side, outside, entering, elapsed: time, start } = transition;
        const frame = doorTransition(time, entering);
        car.setDoor(side, frame.openness);
        positionCar();
        onFoot.follow(entering ? walker : outside, elapsed);
        const approachProgress = entering ? Math.min(1, time / 0.15) : 1;
        const approach = { ...outside };
        for (const axis of ['x', 'y', 'z']) approach[axis] = start[axis] + (outside[axis] - start[axis]) * approachProgress;
        drawOccupant(side, approach, frame.progress, frame.hop);
        if (frame.done) finishTransition();
        else player.redraw();
      } else if (role === 'walking') {
        drawWalker(elapsed);
        updatePrompt();
        player.redraw();
      } else if (role === 'passenger' || fog || streaming?.traffic || moving || suspensionMoved || jumping || driveCameras.settling
        || (laserRack?.on && !laserRackRow.hidden)
        || (chassis && (previous?.y !== chassis.y || previous.pitch !== chassis.pitch || previous.roll !== chassis.roll))) drawCar(elapsed);
    }
    request = requestAnimationFrame(tick);
  }

  function drawWalker(elapsed) {
    onFoot.root.visible = true;
    onFoot.root.position.set(walker.x, walker.y, walker.z);
    onFoot.root.rotation.set(0, walker.yaw, 0);
    onFoot.root.scale.y = 1;
    onFoot.draw(walker.gait ?? 'idle', walker.travel);
    onFoot.follow(walker, elapsed);
  }

  function updatePrompt() {
    const nearby = inGame() && !transition && role === 'walking' && candidate();
    vehicleAction.hidden = !nearby;
    if (!nearby) return;
    const type = nearby.vehicle === state ? asset.model.spec.archetype : nearby.vehicle.type;
    const passenger = type === WAYMO && nearby.side === 'passenger';
    const prompt = `E · ${passenger ? 'Ride in' : 'Drive'} ${carLabel(type)}`;
    if (prompt !== vehicleAction.textContent) vehicleAction.textContent = prompt;
  }

  function refreshRole() {
    const game = inGame();
    const driving = game && role === 'driver' && !transition;
    const walking = game && role === 'walking';
    refreshCameraInput();
    camera.disabled = !driving;
    reset.disabled = !game;
    tuning.hidden = !driving;
    customizer.controls.hidden = !driving;
    carLightsRow.hidden = !driving;
    laserRackRow.hidden = !driving || !laserRack?.available;
    document.querySelector('#speedometer').hidden = !game || walking;
    if (!driving) jumpHud.hidden = true;
    cabin.show(game && !transition && role !== 'walking' && asset.model.spec.archetype === WAYMO ? role : '',
      carLights.levels.interior);
    help.textContent = !game ? `WASD flies · Drag to orbit · Scroll to zoom · ${shortcutText} teleport`
      : transition ? (transition.entering ? 'Getting in…' : 'Getting out…')
      : walking ? 'W/S walk · A/D turn · Shift runs · E enters a nearby car'
      : role === 'passenger' ? 'Waymo drives · F takes the wheel · E exits'
      : `WASD or arrows · Hold Space, release to jump · Arrows flip in air · 1–${DRIVE_CAMERAS.length} cameras · E exits · R resets · ${shortcutText} teleport`
        + (camera.value === 'orbit' ? ' · Drag to orbit · Scroll to zoom' : '')
        + (laserRack?.available ? ' · X lasers · G look · T aim' : '');
    updatePrompt();
  }

  function changeMode() {
    const game = inGame();
    minimap.resetTrail();
    if (request !== undefined) cancelAnimationFrame(request);
    if (drift !== undefined) cancelAnimationFrame(drift);
    request = drift = undefined;
    last = undefined;
    clearDriveInput();
    controls.setEnabled(!game && !paletteOpen);
    root.visible = game;
    if (game) {
      controls.reset();
      player.pause();
      if (!state) resetCar();
      if (role === 'walking') drawWalker();
      selectCamera();
      request = requestAnimationFrame(tick);
    } else {
      abortTransition();
      onFoot.root.visible = false;
      refreshRole();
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
      } else if (action === 'toggle-lasers') {
        if (!laserRackRow.hidden) laserRack.toggle();
        else notice('Get in the Illuminate Sprinter to use its laser rack.', 2500);
      }
    },
    onOpenChange(isOpen) {
      paletteOpen = isOpen;
      clearDriveInput();
      refreshCameraInput();
      controls.setEnabled(!inGame() && !isOpen);
    },
  });

  const carLights = attachCarLights(carLightsRow, car, { signal, onChange: () => {
    refreshRole();
    player.redraw();
  } });
  laserRack = attachLaserRack(laserRackRow, { scene: player.adapter.scene, solid: Boolean(stage), signal,
    onChange: () => {
      refreshRole();
      player.redraw();
    } });
  laserRack.setVehicle(asset.model);
  const cabin = attachWaymoCabin(document.querySelector('#waymo-cabin'), car.body, signal, {
    onDrive: takeWheel, onLight: () => carLights.toggle('interior'), onChange: () => player.redraw(),
  });
  cabin.fit(asset.model.spec);
  const timeOfDay = attachTimeOfDay(document.querySelector('#time-of-day'), player, scene, {
    time: timeSetup?.time, signal, onDaylight: daylight => {
      world?.setDaylight(daylight);
      carLights.setDaylight(daylight);
      laserRack.setDaylight(daylight);
    },
  });
  addEventListener('keydown', event => {
    if (paletteOpen || ride.value !== 'coastal-convertible' || event.altKey || event.ctrlKey || event.metaKey
      || event.target.closest?.('select, button, input, textarea')) return;
    if (event.code === 'Space' && role === 'driver' && !transition) {
      event.preventDefault();
      if (!event.repeat && !jump && chargeStarted === undefined) chargeStarted = performance.now();
    } else if (motion[event.code]) {
      event.preventDefault();
      pressed.add(event.code);
    } else if (event.code === 'KeyE' && !event.repeat) {
      interact();
    } else if (event.code === 'KeyF' && !event.repeat) {
      takeWheel();
    } else if (role === 'driver' && !transition && !event.repeat && cameraKeys.has(event.code)) {
      camera.value = cameraKeys.get(event.code);
      selectCamera();
    } else if (event.code === 'KeyR' && !event.repeat) {
      resetCar();
    }
  }, { signal });
  addEventListener('keyup', event => {
    pressed.delete(event.code);
    if (event.code === 'Space' && chargeStarted !== undefined) chargeReleased = performance.now();
  }, { signal });
  addEventListener('blur', clearDriveInput, { signal });
  addEventListener('blur', cameraInput.cancel, { signal });
  document.addEventListener('visibilitychange', () => {
    last = undefined;
    lastTrafficFrame = undefined;
    fog?.pause();
    clearDriveInput();
    cameraInput.cancel();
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

  const customizer = attachCarCustomizer(tiles, asset, model => {
    setCarModel(model);
    refreshRole();
    drawCar();
  }, signal, { occupants: false });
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
    const actor = root.visible ? role === 'walking' && !transition ? walker : state : undefined;
    laserRack.frame({ body: car.body, camera: active, surface: beamSurface, pixelHeight: renderer.domElement.height,
      visible: root.visible });
    if (fog) {
      fog.frame(active, {
        epochMs: timeOfDay?.epochMs ?? Date.now(), car: actor,
        focus: actor ?? controls.getTarget(),
      });
    } else if (world) {
      world.update(point.x, point.z);
      world.updateLandmarks(point.x, point.z);
      const now = performance.now();
      world.animateTraffic(point.x, point.z, lastTrafficFrame === undefined ? 0 : (now - lastTrafficFrame) / 1000,
        actor);
      lastTrafficFrame = now;
    }
    if (world) {
      const { loaded, pending, degraded } = world.status;
      tiles.textContent = `${loaded} tiles · ${streaming.radius} m${pending ? ` · loading ${pending}` : ''}`
        + (degraded ? ` · ${degraded} partial` : '');
    }
    for (const record of parked) {
      if (Math.hypot(point.x - record.x, point.z - record.z) < 90) placeParked(record);
    }
    if (ride.value === 'coastal-convertible' && !state) return;
    active.getWorldDirection(direction);
    if (Math.hypot(direction.x, direction.z) < 1e-6) {
      direction.setFromMatrixColumn(active.matrixWorld, 1);
    }
    minimap.draw(actor ?? { x: point.x, z: point.z, yaw: Math.atan2(direction.x, direction.z) },
      route.spawn, world?.minimapTiles(), renderer.getPixelRatio());
  } });
  notice();
  // Will's golden hour is what the fog is for, so it starts at sunset unless the viewer chose an hour.
  if (fog && !timeSetup?.time) timeOfDay?.setPreset('sunset');
  resize();
  changeMode();
  if (!route.bridge && !world) player.addRenderHook({ beforeRender() {
    if (!state || !root.visible || state.speed || jump) return;
    const y = surface(state.x, state.z);
    if (y === undefined || y === state.y) return;
    root.position.y = state.y = y;
    root.updateMatrixWorld(true);
    exteriorRig.position.y = y;
    exteriorRig.updateMatrixWorld(true);
    driveCameras.resetFollow();
    updateDriveCamera();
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
    while (parked.length) unpark(parked.at(-1));
    cabin.dispose();
    onFoot.dispose();
    car.dispose();
    controls.dispose();
    adapter.dispose();
    player.dispose();
    renderer.dispose();
  }, { signal });
}

start().catch(error => notice(error.message));
