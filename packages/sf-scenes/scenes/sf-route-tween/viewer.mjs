import { AgXToneMapping, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { landmarkPose, makeRibbon, mountCity } from './city.mjs';
import map from './map.json' with { type: 'json' };
import { landmarks, project } from './map-config.mjs';
import { compileRig, poseAt } from './motion.mjs';
import { findRoute, makeRail, sampleRail, speedProfile } from './route.mjs';

const $ = id => document.getElementById(id);
const [canvas, mini, origin, destination, play, seek, status] = ['city', 'map', 'origin', 'destination', 'play', 'seek', 'status'].map($);
const offline = new URLSearchParams(location.search).get('offline') === '1';
const modes = {
  teleport: { name: 'Teleport', title: 'One-frame transfer.', description: 'Cut straight from the origin to the destination in one frame.' },
  hop: { name: 'Skyline hop', title: 'Up and over.', description: 'Rise along a sinusoidal arc, then swoop into the destination block.' },
  drive: { name: 'Street drive', title: 'Life in fast-forward.', description: 'Follow a real driving route at a constant fast-forward pace.' },
  ramp: { name: 'Speed ramp', title: 'Read the corners.', description: 'Brake for corners and landmarks, then orbit the destination.' },
};

async function run() {
  const response = await fetch('sf-route-tween.vim3d');
  if (!response.ok) throw new Error(`Scene unavailable (HTTP ${response.status})`);
  const text = await response.text();
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 1, 0.45, 14500);
  mountCity(scene, landmarks);
  const poses = landmarks.map(landmarkPose);
  const mapContext = mini.getContext('2d');
  const mapBase = document.createElement('canvas');
  mapBase.width = mini.width;
  mapBase.height = mini.height;
  const baseContext = mapBase.getContext('2d');
  const projectedLandmarks = landmarks.map(({ access }) => project(access));
  for (const [index, { name }] of landmarks.entries()) {
    origin.add(new Option(name, index));
    destination.add(new Option(name, index));
  }
  destination.value = '2';
  let plan, request, ribbon, started, clock = 0, overview = true, dirty = true;
  let width, height, mapPoint;

  function paintMap(marker) {
    const { width: w, height: h } = mini;
    const coordinates = plan?.route.points ?? [projectedLandmarks[+origin.value], projectedLandmarks[+destination.value]];
    const xs = coordinates.map(([x]) => x), zs = coordinates.map(([, z]) => z);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const scale = Math.min((w - 78) / Math.max(500, maxX - minX), (h - 77) / Math.max(375, maxZ - minZ));
    if (!mapPoint) {
      mapPoint = ([x, z]) => [w / 2 + (x - (maxX + minX) / 2) * scale, h / 2 + (z - (maxZ + minZ) / 2) * scale];
      baseContext.fillStyle = '#121b29';
      baseContext.fillRect(0, 0, w, h);
      const stroke = points => points.forEach((p, i) => baseContext[i ? 'lineTo' : 'moveTo'](...mapPoint(p)));
      baseContext.lineWidth = 1.7;
      baseContext.strokeStyle = '#394558';
      baseContext.beginPath();
      for (const [, , , , , points] of map.streets) stroke(points);
      baseContext.stroke();
      baseContext.lineJoin = 'round';
      const color = plan?.street ? '#8bf6d6' : '#ffc38d';
      baseContext.lineWidth = 5;
      baseContext.strokeStyle = color;
      baseContext.shadowColor = color;
      baseContext.shadowBlur = 12;
      baseContext.beginPath();
      stroke(coordinates);
      baseContext.stroke();
      baseContext.shadowBlur = 0;
    }
    mapContext.drawImage(mapBase, 0, 0);
    function pin(position, value, fill, radius) {
      const [x, y] = mapPoint(position);
      mapContext.fillStyle = fill;
      mapContext.beginPath();
      mapContext.arc(x, y, radius, 0, 2 * Math.PI);
      mapContext.fill();
      mapContext.fillStyle = '#13241e';
      mapContext.font = 'bold 16px monospace';
      mapContext.textAlign = 'center';
      mapContext.textBaseline = 'middle';
      mapContext.fillText(value, x, y + 1);
    }
    pin(coordinates[0], 'A', '#8bf6d6', 15);
    pin(coordinates.at(-1), 'B', '#ffc38d', 15);
    if (marker && clock > 0 && clock < plan.duration) pin([marker[0], marker[2]], '', '#fff8e2', 7);
  }

  function setButton(label, symbol) {
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = symbol;
    play.replaceChildren(label, icon);
  }

  function clearRibbon() {
    if (!ribbon) return;
    scene.remove(ribbon);
    for (const mesh of ribbon.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    ribbon = undefined;
  }

  async function prepare() {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    plan = undefined;
    mapPoint = undefined;
    clock = 0;
    started = undefined;
    play.disabled = seek.disabled = true;
    seek.value = 0;
    $('percent').value = '00%';
    setButton('Play transfer', '▶');
    clearRibbon();
    status.textContent = '';
    const a = +origin.value, b = +destination.value;
    const mode = document.querySelector('input[name=mode]:checked').value;
    const street = mode === 'drive' || mode === 'ramp';
    overview = mode !== 'teleport';
    dirty = true;
    $('description').textContent = modes[mode].description;
    $('source').textContent = 'PREPARING ROUTE';
    $('distance').textContent = $('duration').textContent = '—';
    $('detail').textContent = 'READY';
    paintMap();
    if (a === b) {
      $('source').textContent = 'CHOOSE TWO LANDMARKS';
      status.textContent = 'Choose a different destination to start a transfer.';
      return;
    }
    if (street) status.textContent = offline ? 'Reading the local street graph…' : 'Finding a driving route…';
    try {
      const route = street
        ? await findRoute(landmarks[a].access, landmarks[b].access, { offline, signal: controller.signal })
        : { source: 'direct', points: [projectedLandmarks[a], projectedLandmarks[b]] };
      if (controller.signal.aborted) return;
      const path = makeRail(route.points);
      const rig = compileRig(text, path);
      const profile = speedProfile(path, projectedLandmarks.filter((_, i) => i !== a && i !== b));
      const travel = mode === 'ramp' ? profile.seconds : mode === 'drive' ? Math.min(16, Math.max(5, path.length / 155)) : mode === 'hop' ? 6 : 1 / 60;
      const duration = travel + (mode === 'ramp' ? 3.3 : 0);
      const result = { a, b, mode, street, path, route, rig, profile, travel, duration };
      if (mode !== 'teleport') {
        const line = street ? path.rail.map(([x, y, z]) => [x, y + 0.83, z])
          : Array.from({ length: 61 }, (_, i) => poseAt(rig, path, poses[a], poses[b], 'hop', i / 60).eye);
        ribbon = makeRibbon(line, street);
        scene.add(ribbon);
      }
      plan = result;
      mapPoint = undefined;
      $('source').textContent = { offline: 'LOCAL STREET GRAPH', live: 'LIVE OSRM / OSM', direct: 'DIRECT TRANSFER' }[route.source];
      $('distance').textContent = `${(path.length / 1000).toFixed(2)} KM`;
      $('duration').textContent = mode === 'teleport' ? '1 FRAME' : `${duration.toFixed(1)} SEC`;
      status.textContent = street && route.source === 'offline' && !offline ? 'Using built-in streets.' : '';
      play.disabled = false;
      seek.disabled = mode === 'teleport';
      dirty = true;
    } catch (error) {
      if (controller.signal.aborted) return;
      $('source').textContent = 'ROUTE UNAVAILABLE';
      status.textContent = error.message;
    }
  }

  function shot(pose) {
    camera.fov = pose.fovy;
    camera.position.set(...pose.eye);
    camera.lookAt(...pose.target);
    camera.updateProjectionMatrix();
  }

  function draw(time) {
    if (started !== undefined) {
      clock = Math.min(plan.duration, (time - started) / 1000);
      if (clock >= plan.duration) {
        started = undefined;
        setButton('Replay transfer', '↻');
      }
      dirty = true;
    }
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      dirty = true;
    }
    if (dirty && width && height) {
      dirty = false;
      if (overview || !plan) {
        shot({ eye: [1540, 1060, -1140], target: [-160, 105, -20], fovy: 51 });
        $('view-name').textContent = 'ROUTE OVERVIEW';
        $('phase').textContent = '01 / TRANSFER STUDY';
        $('shot').textContent = 'Across the skyline.';
        $('city-caption').textContent = 'Pick two landmarks. Take the streets or skip them entirely.';
        paintMap();
      } else {
        const { a, b, mode, rig, path, profile, travel, duration, street, route } = plan;
        const normalized = Math.min(1, clock / travel);
        const u = mode === 'ramp' ? profile.progress(normalized) : normalized;
        const orbit = clock > travel ? (clock - travel) / (duration - travel) : 0;
        const pose = poseAt(rig, path, poses[a], poses[b], mode, u, orbit);
        shot(pose);
        seek.value = Math.round(1000 * clock / duration);
        $('percent').value = `${String(Math.round(100 * pose.progress)).padStart(2, '0')}%`;
        const statusText = orbit ? 'Arrival orbit' : clock >= duration ? 'Arrived' : clock === 0 ? 'At origin' : 'In transit';
        $('view-name').textContent = modes[mode].name.toUpperCase();
        $('phase').textContent = orbit ? '03 / DESTINATION ORBIT' : clock >= duration ? '03 / ARRIVAL' : '02 / TRANSFER';
        $('shot').textContent = clock >= duration || orbit ? landmarks[b].name : modes[mode].title;
        $('city-caption').textContent = `${landmarks[a].name} → ${landmarks[b].name}`;
        const meter = mode === 'ramp' && !orbit && clock > 0 && clock < duration;
        $('detail').textContent = meter ? 'VARIABLE SPEED' : statusText.toUpperCase();
        const [[ax, az], [bx, bz] = [ax, az]] = route.points;
        paintMap(street ? sampleRail(path, u) : [ax + (bx - ax) * u, 0, az + (bz - az) * u]);
      }
      renderer.render(scene, camera);
    }
    requestAnimationFrame(draw);
  }

  for (const control of [origin, destination, ...document.querySelectorAll('input[name=mode]')]) control.addEventListener('change', prepare);
  $('swap').addEventListener('click', () => {
    [origin.value, destination.value] = [destination.value, origin.value];
    prepare();
  });
  $('overview').addEventListener('click', () => {
    overview = true;
    started = undefined;
    clock = 0;
    seek.value = 0;
    $('percent').value = '00%';
    $('detail').textContent = 'READY';
    setButton('Play transfer', '▶');
    dirty = true;
  });
  play.addEventListener('click', () => {
    if (!plan) return;
    overview = false;
    if (plan.mode === 'teleport') {
      clock = clock === 0 ? plan.duration : 0;
      if (clock > 0) setButton('Reset transfer', '↻');
      else setButton('Play transfer', '▶');
    } else if (started !== undefined) {
      started = undefined;
      setButton('Resume transfer', '▶');
    } else {
      if (clock >= plan.duration) clock = 0;
      started = performance.now() - 1000 * clock;
      setButton('Pause transfer', 'Ⅱ');
    }
    dirty = true;
  });
  seek.addEventListener('input', () => {
    if (!plan) return;
    overview = false;
    started = undefined;
    clock = plan.duration * Number(seek.value) / 1000;
    setButton(clock >= plan.duration ? 'Replay transfer' : 'Resume transfer', clock >= plan.duration ? '↻' : '▶');
    dirty = true;
  });
  void prepare();
  requestAnimationFrame(draw);
}

run().catch(error => {
  status.textContent = error.message;
  console.error(error);
});
