import { applyMat4, mat4Multiply, mat4RotateY, mat4Translate } from './mesh.mjs';

const degrees = 180 / Math.PI;
const gaitSteps = 24;
const axes = ['tx', 'ty', 'tz', 'rx', 'ry', 'rz'];

function rigidInverse(m) {
  return [
    m[0], m[4], m[8], -(m[0] * m[3] + m[4] * m[7] + m[8] * m[11]),
    m[1], m[5], m[9], -(m[1] * m[3] + m[5] * m[7] + m[9] * m[11]),
    m[2], m[6], m[10], -(m[2] * m[3] + m[6] * m[7] + m[10] * m[11]),
    0, 0, 0, 1,
  ];
}

function transformPorts(m) {
  const ry = Math.asin(Math.max(-1, Math.min(1, -m[8])));
  const locked = Math.abs(Math.cos(ry)) <= 1e-8;
  const rx = locked ? 0 : Math.atan2(m[9], m[10]);
  const rz = locked ? Math.atan2(-m[1], m[5]) : Math.atan2(m[4], m[0]);
  return [m[3], m[7], m[11], rx * degrees, ry * degrees, rz * degrees];
}

function tracks(duration, samples) {
  return axes.flatMap((axis, i) => {
    const stops = samples.map(({ seconds, values, headings }) => ({
      pos: seconds / duration, value: values[i],
      ...(headings !== undefined && axis === 'ry' && { value: headings, interp: 'constant' }),
    }));
    const value = stops[0].value;
    return Math.abs(value) < 1e-10 && stops.every(stop => Math.abs(stop.value) < 1e-10) ? []
      : [{ axis, duration, stops }];
  });
}

export function characterSceneMeshes(asset, time = 0, sampleHeight) {
  const motion = asset.motion;
  if (!motion) return asset.modelAt(time, sampleHeight).meshes;
  const { duration, gaitDuration, turns } = motion;
  const model = asset.modelAt(time, sampleHeight, true);
  const { position: [x, z], yawDeg, baseY } = model.spec;
  const phase = (time % duration) / duration;
  const gaitPhase = (time % gaitDuration) / gaitDuration;
  const startHeight = sampleHeight?.(x, z) ?? 0;
  const times = sampleHeight ? turns.slice(1).flatMap((end, i) => {
    const start = turns[i];
    const count = Math.min(64, Math.ceil((end - start) * 4));
    return Array.from({ length: count }, (_, j) => start + (end - start) * j / count);
  }).concat(duration) : turns;
  const path = tracks(duration, times.map((seconds, i) => {
    const { position: [x, z] } = asset.sample(seconds);
    const headingTime = i < times.length - 1 ? (seconds + times[i + 1]) / 2 : 0;
    return { seconds, values: [x, baseY + (sampleHeight?.(x, z) ?? startHeight) - startHeight, z, 0, 0, 0],
      headings: asset.sample(headingTime).yawDeg,
    };
  }));
  const poses = Array.from({ length: gaitSteps + 1 }, (_, i) => {
    const seconds = i * gaitDuration / gaitSteps;
    return { seconds, joints: asset.modelAt(i === gaitSteps ? 0 : seconds, undefined, true).jointTransforms };
  });
  const toBody = rigidInverse(mat4Multiply(mat4Translate(x, baseY, z), mat4RotateY(yawDeg)));
  const animation = { id: model.id, path, phase, gaitPhase, parts: new Map() };
  return model.meshes.map(({ rigPart = 'body', ...mesh }) => {
    if (!animation.parts.has(rigPart)) {
      animation.parts.set(rigPart, tracks(gaitDuration, poses.map(({ seconds, joints }) => ({
        seconds, values: transformPorts(joints[rigPart]),
      }))));
    }
    const toPart = mat4Multiply(rigidInverse(model.jointTransforms[rigPart]), toBody);
    return { ...mesh, animation, animationPart: rigPart, animationGeometry: applyMat4(mesh.geometry, toPart) };
  });
}

export function characterAnimationLines(animation, name, root, offsetY) {
  const nullLines = (node, parent) => ['add null', `name ${node}`,
    ...(parent ? [`parent /obj/${node} /obj/${parent}`] : [])];
  const channelLines = (node, tracks, phase, shiftY = 0) => tracks.flatMap(({ axis, duration, stops }) => {
    const channel = `/ch/${node}-${axis}`;
    return [`node ${channel} ch:ramp`, `set stops ${JSON.stringify(stops)}`,
      `expr /obj/${node}/${axis} "chramp('${channel}', ($T / ${duration} + ${phase}) % 1)${axis === 'ty' && shiftY ? ` + (${shiftY})` : ''}"`];
  });
  return [
    ...nullLines(name, root),
    ...(offsetY && !animation.path.some(({ axis }) => axis === 'ty') ? [`position 0 ${offsetY} 0`] : []),
    ...channelLines(name, animation.path, animation.phase, offsetY),
    ...[...animation.parts].flatMap(([part, tracks]) => {
      const node = `${name}-${part}`;
      return [...nullLines(node, name), ...channelLines(node, tracks, animation.gaitPhase)];
    }),
  ];
}
