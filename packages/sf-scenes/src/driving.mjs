export const CAR_CAMERAS = [
  { id: 'chase', label: 'Rear chase', position: [0, 2.5, -7.2], target: [0, 1.25, 13], fovy: 60 },
  { id: 'hood', label: 'Hood', position: [0, 1.06, 1.72], target: [0, 1.24, 22], fovy: 63 },
  { id: 'driver', label: 'Driver POV', position: [0.44, 1.41, 0.16], target: [0.44, 1.52, 22], fovy: 68 },
  { id: 'side', label: 'Left side', position: [5.5, 1.65, -1.4], target: [0, 0.87, 0.5], fovy: 52 },
  { id: 'overhead', label: 'Overhead', position: [0, 13, 0.3], target: [0, 0, 0.3], up: [0, 0, 1], fovy: 48 },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const toward = (value, target, delta) => value + clamp(target - value, -delta, delta);

export function easeCityDriveHeight(current, target, elapsed) {
  const difference = target - current;
  return Math.abs(difference) < 0.005 ? target : current + difference * -Math.expm1(-elapsed * 22);
}

export function advanceDrive(state, input, elapsed, surfaceAt) {
  if (!Number.isFinite(elapsed) || elapsed <= 0) return state;
  const steps = Math.ceil(elapsed * 60);
  const dt = elapsed / steps;
  for (let i = 0; i < steps; i++) state = driveStep(state, input, dt, surfaceAt);
  return state;
}

function driveStep(state, { throttle, steer, brake }, dt, surfaceAt) {
  let speed = state.speed;
  if (brake || !throttle || (speed && Math.sign(speed) !== throttle)) {
    speed = toward(speed, 0, dt * (brake ? 17 : throttle ? 13 : 2.3));
  } else {
    speed = clamp(speed + throttle * dt * (throttle > 0 ? 6.5 : 3.5), -8, 31);
  }
  const steering = toward(state.steering, steer * 0.53, dt * 2.7);
  const yaw = state.yaw + speed * Math.tan(steering) * dt / 3.03;
  if (speed === 0) return { ...state, steering, speed };
  const middleYaw = (state.yaw + yaw) / 2;
  const x = state.x + Math.sin(middleYaw) * speed * dt;
  const z = state.z + Math.cos(middleYaw) * speed * dt;
  const y = surfaceAt(x, z);
  return Number.isFinite(y) ? { x, y, z, yaw, speed, steering } : { ...state, speed: 0, steering };
}

export function bridgeSurface({ start, end, halfWidth, y }) {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const dx = (end[0] - start[0]) / length;
  const dz = (end[1] - start[1]) / length;
  return (x, z) => {
    const east = x - start[0], south = z - start[1];
    const along = east * dx + south * dz;
    const cross = east * dz - south * dx;
    return along >= 2.75 && along <= length - 2.75 && Math.abs(cross) <= halfWidth - 1.25 ? y : undefined;
  };
}
