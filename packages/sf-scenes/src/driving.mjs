import { carAxles, carHalfTrack } from './vehicles/car-wheel-layout.mjs';
import { ARCHETYPES, BODY_STYLES } from './vehicles/catalog.mjs';

export const CAR_CAMERAS = [
  { id: 'chase', label: 'Rear chase', position: [0, 2.5, -7.2], target: [0, 1.25, 13], fovy: 60 },
  { id: 'hood', label: 'Hood', position: [0, 1.06, 1.72], target: [0, 1.24, 22], fovy: 63 },
  { id: 'driver', label: 'Driver POV', position: [0.44, 1.41, 0.16], target: [0.44, 1.52, 22], fovy: 68 },
  { id: 'side', label: 'Left side', position: [5.5, 1.65, -1.4], target: [0, 0.87, 0.5], fovy: 52 },
  { id: 'overhead', label: 'Overhead', position: [0, 13, 0.3], target: [0, 0, 0.3], up: [0, 0, 1], fovy: 48 },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const toward = (value, target, delta) => value + clamp(target - value, -delta, delta);
const body = BODY_STYLES[ARCHETYPES['coastal-convertible'].body];
const heightBlend = elapsed => -Math.expm1(-elapsed * 22);

export function easeCityDriveHeight(current, target, elapsed) {
  const difference = target - current;
  return difference > -0.005 ? target : current + difference * heightBlend(elapsed);
}

export function createCityDriveSeating(body) {
  const [frontZ, rearZ] = carAxles(body);
  const halfTrack = carHalfTrack(body);
  const contacts = [[-halfTrack, frontZ], [halfTrack, frontZ], [-halfTrack, rearZ], [halfTrack, rearZ]];
  const chassisMidZ = (frontZ + rearZ) / 2;
  return (pose, previous, elapsed, surfaceAt) =>
    seatCar(pose, previous, elapsed, surfaceAt, { body, contacts, chassisMidZ, halfTrack });
}

export const seatCityDrive = createCityDriveSeating(body);

function seatCar({ x, y, z, yaw }, previous, elapsed, surfaceAt, { body, contacts, chassisMidZ, halfTrack }) {
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sample = (across, along) => surfaceAt(x + across * cosYaw + along * sinYaw, z - across * sinYaw + along * cosYaw);
  const [frontRight, frontLeft, rearRight, rearLeft] = contacts.map(([u, v]) => sample(u, v) ?? y);
  const grade = (frontLeft + frontRight - rearLeft - rearRight) / (2 * body.wheelbaseM);
  const bank = (frontLeft + rearLeft - frontRight - rearRight) / (4 * halfTrack);
  const easeTilt = (current, target) => current === undefined || Math.abs(target - current) < 0.0001
    ? target : current + (target - current) * heightBlend(elapsed);
  const pitch = easeTilt(previous?.pitch, -Math.atan(grade));
  const roll = easeTilt(previous?.roll, Math.atan2(bank, Math.hypot(1, grade)));
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const sinRoll = Math.sin(roll), cosRoll = Math.cos(roll);

  // Apply roll then pitch (Three.js YXZ order) before sampling below each support point.
  const requiredY = (u, h, v) => {
    const rolledY = u * sinRoll + h * cosRoll;
    const ground = sample(u * cosRoll - h * sinRoll, rolledY * sinPitch + v * cosPitch) ?? y;
    return ground - (rolledY * cosPitch - v * sinPitch);
  };
  const support = Math.max(requiredY(0, body.clearanceM, chassisMidZ),
    ...contacts.map(([u, v]) => requiredY(u, 0, v)));
  return { y: easeCityDriveHeight(previous?.y ?? support, support, elapsed), pitch, roll };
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
  const yaw = state.yaw + speed * Math.tan(steering) * dt / body.wheelbaseM;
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
