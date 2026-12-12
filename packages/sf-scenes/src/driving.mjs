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
const DEG_TO_RAD = Math.PI / 180;
const MPH_TO_MPS = 0.44704;

export const DRIVE_PARAM_SPECS = Object.freeze([
  Object.freeze({ key: 'steerTau', label: 'Steer filter', unit: 'ms', scale: 1000, min: 0, max: 0.6, step: 0.02, default: 0.18 }),
  Object.freeze({ key: 'maxSteerDeg', label: 'Max steer', unit: '°', scale: 1, min: 10, max: 45, step: 1, default: 30 }),
  Object.freeze({ key: 'speedSensitivity', label: 'Speed damping', unit: '', scale: 1, min: 0, max: 1, step: 0.05, default: 0.45 }),
  Object.freeze({ key: 'accel', label: 'Acceleration', unit: 'm/s²', scale: 1, min: 2, max: 15, step: 0.5, default: 6.5 }),
  Object.freeze({ key: 'topSpeedMph', label: 'Top speed', unit: 'mph', scale: 1, min: 20, max: 120, step: 5, default: 70 }),
]);

export const DEFAULT_DRIVE_PARAMS = Object.freeze(
  Object.fromEntries(DRIVE_PARAM_SPECS.map(spec => [spec.key, spec.default])),
);

export function normalizeDriveParams(overrides) {
  if (!overrides) return DEFAULT_DRIVE_PARAMS;
  const result = {};
  for (const { key, min, max, default: fallback } of DRIVE_PARAM_SPECS) {
    const raw = overrides[key];
    const value = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
    result[key] = Number.isFinite(value) ? clamp(value, min, max) : fallback;
  }
  return result;
}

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

export function advanceDrive(state, input, elapsed, surfaceAt, params) {
  if (!Number.isFinite(elapsed) || elapsed <= 0) return state;
  const resolved = normalizeDriveParams(params);
  const steps = Math.ceil(elapsed * 60);
  const dt = elapsed / steps;
  for (let i = 0; i < steps; i++) state = driveStep(state, input, dt, surfaceAt, resolved);
  return state;
}

function driveStep(state, { throttle, steer, brake }, dt, surfaceAt, params) {
  let speed = state.speed;
  const maxSpeed = params.topSpeedMph * MPH_TO_MPS;
  if (brake || !throttle || (speed && Math.sign(speed) !== throttle)) {
    speed = toward(speed, 0, dt * (brake ? 17 : throttle ? 13 : 2.3));
  } else {
    const reverseAccel = Math.min(params.accel * 0.55, 5);
    speed = clamp(speed + throttle * dt * (throttle > 0 ? params.accel : reverseAccel), -8, maxSpeed);
  }
  const maxSteerRad = params.maxSteerDeg * DEG_TO_RAD;
  const speedScale = 1 / (1 + params.speedSensitivity * (Math.abs(speed) / 10));
  const targetSteering = clamp(steer, -1, 1) * maxSteerRad * speedScale;
  const alpha = params.steerTau > 1e-6 ? -Math.expm1(-dt / params.steerTau) : 1;
  let steering = state.steering + (targetSteering - state.steering) * alpha;
  if (targetSteering === 0 && Math.abs(steering) < 1e-4) steering = 0;
  const yaw = state.yaw + speed * Math.tan(steering) * dt / body.wheelbaseM;
  if (speed === 0) return { ...state, steering, speed };
  const middleYaw = (state.yaw + yaw) / 2;
  const x = state.x + Math.sin(middleYaw) * speed * dt;
  const z = state.z + Math.cos(middleYaw) * speed * dt;
  const y = surfaceAt(x, z);
  return Number.isFinite(y) ? { x, y, z, yaw, speed, steering } : { ...state, speed: 0, steering };
}

function bridgeSurfaceWithin({ start, end }, endMargin, halfWidth, heightAt) {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const dx = (end[0] - start[0]) / length;
  const dz = (end[1] - start[1]) / length;
  return (x, z) => {
    const east = x - start[0], south = z - start[1];
    const along = east * dx + south * dz;
    const cross = east * dz - south * dx;
    if (along >= endMargin && along <= length - endMargin && Math.abs(cross) <= halfWidth) {
      return heightAt(Math.abs(cross));
    }
  };
}

export function bridgeSurface(bridge) {
  return bridgeSurfaceWithin(bridge, 2.75, bridge.halfWidth - 1.25, () => bridge.y);
}

export function bridgeWalkingSurface(bridge) {
  return bridgeSurfaceWithin(bridge, 0, bridge.deckHalfWidth, cross => cross < bridge.halfWidth ? bridge.y : bridge.walkwayY);
}
