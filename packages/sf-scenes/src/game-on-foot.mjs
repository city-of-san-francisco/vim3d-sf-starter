import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { createMeshGeometry } from '@constructive-3d/threejs/esm/geometry.js';
import { buildCharacter } from './characters/character.mjs';
import { seededCharacterOptions } from './characters/character-asset.mjs';

const WALK_SPEED = 2.2, RUN_SPEED = 5.5, TURN_SPEED = 2.4;
const REACH = 1.65;
export const DOOR_SECONDS = 0.66;
const clamp01 = t => Math.min(1, Math.max(0, t));
const smooth = x => x * x * (3 - 2 * x);

export function carLocal(pose, across, along) {
  const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw);
  return { x: pose.x + across * c + along * s, z: pose.z - across * s + along * c };
}

export function carFootprintRadius({ lengthM, widthM }) {
  return Math.hypot(lengthM, widthM) / 2;
}

export function clearResetPose(spawn, radius, parked, surface) {
  const clear = point => parked.every(car => Math.hypot(point.x - car.x, point.z - car.z) >= radius + car.radius);
  if (clear(spawn)) return { ...spawn, y: surface(spawn.x, spawn.z) ?? spawn.y };
  for (let step = 1; step <= 30; step++) {
    for (const along of [-step, step]) {
      const point = carLocal(spawn, 0, along);
      if (!clear(point)) continue;
      const y = surface(point.x, point.z);
      if (Number.isFinite(y)) return { ...spawn, ...point, y };
    }
  }
}

export function doorApproach(pose, door) {
  return carLocal(pose, door.hinge[0] + door.side * 0.65, door.centerZ);
}

export function exitAt(pose, doors, preferred, surface) {
  for (const side of [preferred, preferred === 'driver' ? 'passenger' : 'driver']) {
    const point = doorApproach(pose, doors[side]);
    const y = surface(point.x, point.z);
    if (Number.isFinite(y)) return { side, point: { ...point, y } };
  }
}

export function nearbyVehicle(walker, vehicles, specs) {
  let nearest, distance = REACH;
  for (const vehicle of vehicles) {
    if (Math.hypot(vehicle.x - walker.x, vehicle.z - walker.z) > 5) continue;
    for (const [side, door] of Object.entries(specs(vehicle))) {
      const point = doorApproach(vehicle, door);
      const gap = Math.hypot(walker.x - point.x, walker.z - point.z);
      if (gap >= distance) continue;
      nearest = { vehicle, side };
      distance = gap;
    }
  }
  return nearest;
}

export function walkStep(state, { forward, turn, run }, elapsed, surface) {
  const yaw = state.yaw + turn * TURN_SPEED * elapsed;
  const distance = forward * (run ? RUN_SPEED : WALK_SPEED) * elapsed;
  const { x, z } = carLocal({ ...state, yaw }, 0, distance);
  const y = surface(x, z);
  if (!Number.isFinite(y)) return { ...state, yaw, gait: 'idle' };
  return { x, y, z, yaw, gait: !distance ? 'idle' : run ? 'run' : 'walk',
    travel: state.travel + Math.abs(distance) };
}

export function doorTransition(elapsed, entering) {
  const t = clamp01(elapsed / DOOR_SECONDS);
  const openness = smooth(clamp01(t / 0.26)) * smooth(clamp01((1 - t) / 0.25));
  const stride = smooth(clamp01((t - 0.18) / 0.59));
  return { openness, progress: entering ? stride : 1 - stride, hop: Math.sin(stride * Math.PI) * 0.24, done: t === 1 };
}

function gaitPose(gait, phase) {
  const run = gait === 'run';
  const swing = Math.cos(phase * 2 * Math.PI);
  const arm = (run ? 40 : 23) * swing, leg = (run ? 38 : 25) * swing;
  return {
    pose: run ? 'jog-stride' : 'walk',
    poseOverrides: {
      shoulderL: [-arm, 0, 8], shoulderR: [arm, 0, -8],
      hipL: [leg, 0, 2], hipR: [-leg, 0, -2],
      kneeL: [7 + (run ? 54 : 24) * Math.max(0, swing), 0, 0],
      kneeR: [7 + (run ? 54 : 24) * Math.max(0, -swing), 0, 0],
    },
  };
}

export function createOnFootView(scene, surface, far) {
  const root = new Group(), camera = new PerspectiveCamera(60, 1, 0.055, far);
  const options = seededCharacterOptions('sf-game-player', { archetype: 'fog-hoodie' });
  const frames = new Map(), materials = new Map();
  const goal = new Vector3(), target = new Vector3();
  let current;
  root.name = 'player-character';
  root.visible = false;
  scene.add(root);

  function draw(gait, travel = 0) {
    const frame = Math.floor(travel * (gait === 'run' ? 6 : 9)) % 12;
    const key = gait === 'walk' || gait === 'run' ? `${gait}:${frame}` : gait;
    if (!frames.has(key)) {
      const group = new Group();
      const model = buildCharacter({ ...options,
        ...(gait === 'walk' || gait === 'run' ? gaitPose(gait, frame / 12) : { pose: gait }) });
      group.userData.hip = model.anchors.hipY;
      group.userData.height = model.stats.bounds.max[1];
      for (const { geometry, color } of model.meshes) {
        if (!materials.has(color)) materials.set(color, new MeshStandardMaterial({ color, roughness: 0.87 }));
        group.add(new Mesh(createMeshGeometry(geometry.positions, geometry.indices), materials.get(color)));
      }
      frames.set(key, group);
    }
    const next = frames.get(key);
    if (next !== current) {
      current?.removeFromParent();
      root.add(next);
      current = next;
    }
    return current.userData;
  }

  return {
    root, camera, draw,
    follow({ x, y, z, yaw }, elapsed) {
      const behind = carLocal({ x, z, yaw }, 0.48, -4.25);
      const height = Math.max(y + 2.65, (surface(behind.x, behind.z) ?? y) + 1.65);
      goal.set(behind.x, height, behind.z);
      target.set(x, y + 1.22, z);
      camera.position.lerp(goal, elapsed ? 1 - Math.exp(-13 * elapsed) : 1);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    },
    dispose() {
      root.removeFromParent();
      for (const group of frames.values()) for (const mesh of group.children) mesh.geometry.dispose();
      for (const material of materials.values()) material.dispose();
    },
  };
}
