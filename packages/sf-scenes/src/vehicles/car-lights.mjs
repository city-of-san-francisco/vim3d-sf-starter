import { Color, Group, PointLight, SpotLight } from 'three';

export const CAR_LIGHT_MODES = Object.freeze(['auto', 'on', 'off']);
// Auto headlights come on in civil twilight; the cabin light waits for real dark.
export const AUTO_HEADLIGHT_DAYLIGHT = 0.6;
export const AUTO_INTERIOR_DAYLIGHT = 0.25;

const LAMP_SLOTS = { light: 'headlight', tail: 'tail', interior: 'interior' };
const LAMP_GLOW = {
  headlight: { color: '#fff1cf', on: 2.2 },
  tail: { color: '#ff2b1c', on: 1.4 },
  interior: { color: '#ffcf8a', on: 0.22 },
  window: { color: '#ffcf8a', on: 0.3 },
};
const BEAM = { color: '#fff1d8', intensity: 320, distance: 70, angle: 0.58, penumbra: 0.6, reach: 12, drop: 1.3 };
const CABIN = { color: '#ffd6a0', intensity: 0.7, distance: 2.4, rise: 0.4 };

// Opaque glazing hides the cabin, so a lit interior shows as warm windows instead.
export function lampRole(meshName, opacity = 1) {
  const slot = meshName.slice(meshName.lastIndexOf('--') + 2);
  return slot === 'glass' ? (opacity < 1 ? undefined : 'window') : LAMP_SLOTS[slot];
}

function lit(mode, daylight, threshold) {
  return mode === 'on' || (mode !== 'off' && daylight < threshold);
}

export function carLightLevels({ headlights = 'auto', interior = 'auto' } = {}, daylight = 1) {
  for (const mode of [headlights, interior]) {
    if (!CAR_LIGHT_MODES.includes(mode)) throw new Error(`Unknown car light mode: ${mode}`);
  }
  return {
    headlights: lit(headlights, daylight, AUTO_HEADLIGHT_DAYLIGHT),
    interior: lit(interior, daylight, AUTO_INTERIOR_DAYLIGHT),
  };
}

export function lampGlowColor(role) {
  return new Color(LAMP_GLOW[role].color);
}

export function lampIntensity(role, levels) {
  const on = role === 'interior' || role === 'window' ? levels.interior : levels.headlights;
  return on ? LAMP_GLOW[role].on : 0;
}

function slotBounds(model, slot) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { name, boundsMeters } of model.meshes) {
    if (!name.endsWith(`--${slot}`)) continue;
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], boundsMeters.min[i]);
      max[i] = Math.max(max[i], boundsMeters.max[i]);
    }
  }
  return Number.isFinite(min[0]) ? { min, max } : undefined;
}

export function carLampPlacement(model) {
  const { min, max } = model.stats.bounds;
  const front = slotBounds(model, 'light');
  const cabin = slotBounds(model, 'interior');
  const beamY = front ? (front.min[1] + front.max[1]) / 2 : min[1] + (max[1] - min[1]) * 0.4;
  const beamZ = front ? front.max[2] : max[2];
  const cabinCenter = cabin
    ? [(cabin.min[0] + cabin.max[0]) / 2, cabin.max[1] + CABIN.rise, (cabin.min[2] + cabin.max[2]) / 2]
    : [0, min[1] + (max[1] - min[1]) * 0.7, (min[2] + max[2]) / 2];
  return {
    beam: { position: [0, beamY, beamZ + 0.05], target: [0, Math.max(0, beamY - BEAM.drop), beamZ + BEAM.reach] },
    cabin: cabinCenter,
  };
}

// Lights stay in the scene at zero intensity so switching them never changes the light count (no shader recompiles).
export function createCarLamps() {
  const group = new Group();
  group.name = 'car-lamps';
  const beam = new SpotLight(BEAM.color, 0, BEAM.distance, BEAM.angle, BEAM.penumbra, 2);
  beam.name = 'car-headlight-beam';
  const cabin = new PointLight(CABIN.color, 0, CABIN.distance, 2);
  cabin.name = 'car-interior-light';
  group.add(beam, beam.target, cabin);
  return {
    group,
    fit(model) {
      const { beam: placement, cabin: center } = carLampPlacement(model);
      beam.position.fromArray(placement.position);
      beam.target.position.fromArray(placement.target);
      cabin.position.fromArray(center);
    },
    set(levels) {
      beam.intensity = levels.headlights ? BEAM.intensity : 0;
      cabin.intensity = levels.interior ? CABIN.intensity : 0;
    },
    dispose() {
      beam.dispose();
      cabin.dispose();
      group.removeFromParent();
    },
  };
}
