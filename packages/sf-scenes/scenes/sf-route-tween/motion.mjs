import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { arrivalOrbit, sampleRail } from './route.mjs';

const axes = ['x', 'y', 'z'];
const liveChannels = { playback: ['u'], ahead: axes, poses: ['lift',
  ...['e', 'f', 'a', 'b'].flatMap(prefix => axes.map(axis => prefix + axis))] };
const streetCamera = '/obj/street';
const skylineCamera = '/obj/skyline';
const arrivals = new WeakMap();

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('; '));
  return result.value;
}

export function compileRig(text, { rail }) {
  const points = rail.length === 1 ? [...rail, [rail[0][0] + 0.1, ...rail[0].slice(1)]] : rail;
  const route = ['begin', ...points.map(point => point.join(' ')), 'end', 'name route'].join('\n');
  return value(compileScene({ path: 'sf-route-tween.c3d', text }, {
    liveChannels, readFile: path => path === 'route.inc' ? route : null,
  }));
}

function ports(point, prefix = '') {
  return Object.fromEntries(axes.map((axis, i) => [prefix + axis, point[i]]));
}

export function poseAt(rig, path, from, to, mode, u, orbit = 0) {
  const street = mode === 'drive' || mode === 'ramp';
  const progress = mode === 'teleport' ? Number(u > 0) : u;
  const along = Math.min(path.length, progress * path.length);
  const eyeOnRail = sampleRail(path, progress);
  const ahead = sampleRail(path, Math.min(1, progress + 29 / Math.max(1, path.length)));
  const remaining = path.length - along;
  const blend = Math.max(0, 1 - remaining / 34);
  const gaze = ahead.map((value, i) =>
    (value + (i === 1 ? 9 : 0)) * (1 - blend) + to.target[i] * blend);
  const lift = Math.max(360, Math.min(740, Math.hypot(from.eye[0] - to.eye[0], from.eye[2] - to.eye[2]) * 0.34));
  const snapshot = value(evaluateFrame(rig, 0, {
    liveChannels: { playback: { u: progress }, ahead: ports(gaze),
      poses: { ...ports(from.eye, 'e'), ...ports(to.eye, 'f'), ...ports(from.target, 'a'), ...ports(to.target, 'b'), lift } },
    ...(street && { cameraProgress: { camera: streetCamera, progress } }),
  }));
  const camera = snapshot.cameras.find(({ path }) => path === (street ? streetCamera : skylineCamera)).camera;
  const refTarget = snapshot.objects.find(({ path }) => path === (street ? '/obj/look-ahead' : '/obj/skyline-target'));
  const target = axes.map(axis => refTarget.parameters['t' + axis]);
  let eye = street && !path.length ? [eyeOnRail[0], eyeOnRail[1] + 8, eyeOnRail[2]] : camera.position;
  if (mode === 'ramp' && u === 1 && orbit > 0) {
    let arrival = arrivals.get(rig);
    if (arrival?.destination !== to) {
      arrival = { destination: to, sample: arrivalOrbit(eye, to.target) };
      arrivals.set(rig, arrival);
    }
    eye = arrival.sample(orbit);
  }
  return { eye, target, fovy: camera.fovy, progress: snapshot.channels['/ch/progress/value'] };
}
