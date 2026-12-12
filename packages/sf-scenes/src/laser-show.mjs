/**
 * What the Illuminate rack shows and where it points, without any rendering: the
 * colours come from Wave Grid's own looks evaluated on the rack's Wave Grid layout,
 * and the aim is a yaw and pitch in the car's frame (+z forward, +y up).
 */
import { angleDelta, applyScene, evaluateAnimation, looksForLayout } from '@wavegrid/animations';
import { laserRackLayout } from './vehicles/laser-rack.mjs';

export const LASER_AIMS = [
  { id: 'forward', label: 'Forward' },
  { id: 'sweep', label: 'Sweep' },
  { id: 'cursor', label: 'Cursor' },
];

const HIDDEN_SCENES = new Set(['off', 'night']);
const DEFAULT_LOOK = 'animation:rainbow';
const PITCH_LIMITS = [-0.35, 1.35];

export const lookKey = ({ kind, id }) => `${kind}:${id}`;

/** Every Wave Grid look that suits the layout and puts light out. */
export function laserLooks(layout = laserRackLayout()) {
  return looksForLayout(layout).filter(look => !look.reason && !(look.kind === 'scene' && HIDDEN_SCENES.has(look.id)));
}

/** Wave Grid's HSB (h in degrees, s and b in percent) to linear RGB in 0–1. */
export function hsbToLinear(h, s, b) {
  const v = Math.max(0, Math.min(1, b / 100));
  const c = v * Math.max(0, Math.min(1, s / 100));
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, bl] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x]
    : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  return [linear(r + m), linear(g + m), linear(bl + m)];
}

/** Runs one Wave Grid look over the layout's fixtures at Wave Grid's 60 ticks a second. */
export function createLaserShow(layout = laserRackLayout(), { look = DEFAULT_LOOK, response = 14 } = {}) {
  const looks = laserLooks(layout);
  const grid = layout.fixtures.map(() => ({ h: 0, s: 0, b: 0, targetH: 0, targetS: 0, targetB: 0 }));
  let current = looks.find(item => lookKey(item) === look) ?? looks[0];
  let tick = 0;

  function setLook(key) {
    const next = looks.find(item => lookKey(item) === key);
    if (!next) throw new Error(`Unknown laser look: ${key}`);
    current = next;
    if (next.kind === 'scene') applyScene(grid, next.id, layout);
  }
  setLook(lookKey(current));

  return {
    layout,
    looks,
    grid,
    get look() { return lookKey(current); },
    get label() { return current.label; },
    setLook,
    cycle(step = 1) {
      const index = looks.indexOf(current);
      setLook(lookKey(looks[(index + step + looks.length) % looks.length]));
    },
    step(dt) {
      tick += dt * 60;
      if (current.kind === 'animation') evaluateAnimation(grid, current.id, tick, 1, layout);
      const k = 1 - Math.exp(-Math.max(0, dt) * response);
      for (const cell of grid) {
        cell.h = (cell.h + angleDelta(cell.h, cell.targetH) * k + 360) % 360;
        cell.s += (cell.targetS - cell.s) * k;
        cell.b += (cell.targetB - cell.b) * k;
      }
    },
    /** Linear RGB per fixture into `out` (3 floats each). */
    colors(out = new Float32Array(grid.length * 3)) {
      grid.forEach(({ h, s, b }, i) => out.set(hsbToLinear(h, s, b), i * 3));
      return out;
    },
  };
}

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Where the rack points for an aim mode, `t` seconds in; `cursor` is the aim toward the pointer. */
export function aimFor(mode, t, cursor) {
  if (mode === 'sweep') return { yaw: 0.65 * Math.sin(t * 0.8), pitch: 0.28 + 0.16 * Math.sin(t * 0.53) };
  if (mode === 'cursor' && cursor) return clampAim(cursor);
  return { yaw: 0, pitch: 0.1 };
}

export function clampAim({ yaw, pitch }) {
  return { yaw: wrap(yaw), pitch: Math.max(PITCH_LIMITS[0], Math.min(PITCH_LIMITS[1], pitch)) };
}

/** Turns `aim` toward `target` at most `rate` radians a second, the long way round never. */
export function slewAim(aim, target, dt, rate = 2.4) {
  const step = rate * Math.max(0, dt);
  const move = (from, delta) => from + Math.sign(delta) * Math.min(Math.abs(delta), step);
  return clampAim({ yaw: move(aim.yaw, wrap(target.yaw - aim.yaw)), pitch: move(aim.pitch, target.pitch - aim.pitch) });
}

/** The aim, in the car's frame, toward a point given in the car's frame. */
export function aimToward([x, y, z]) {
  return clampAim({ yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) });
}

/**
 * The direction one fixture fires for an aim, in the car's frame. Columns fan out
 * across the rack and the back row sits a little higher so it clears the front one.
 */
export function fixtureDirection({ u = 0.5, v = 0.5 }, { yaw, pitch }, { fan = 0.2, lift = 0.05 } = {}) {
  const y = yaw + (u - 0.5) * 2 * fan;
  const p = pitch + (v - 0.5) * 2 * lift;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
}

/** How far the beams fly into open air: ten miles, past anything the camera can still pick out. */
export const LASER_RANGE = 16_000;

/**
 * How far a beam from `origin` along unit `dir` travels before it meets the ground
 * `surface(x, z)` describes, up to `range`. `hit` is false when it reaches open air.
 * Steps grow with distance up to `maxStep`, and a rising beam above `ceiling` stops
 * sampling, since no ground is that high.
 */
export function traceBeam(origin, dir, surface, range = LASER_RANGE, { maxStep = 200, ceiling = 1000 } = {}) {
  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = dir;
  const below = t => {
    const ground = surface?.(ox + dx * t, oz + dz * t);
    return ground !== undefined && Number.isFinite(ground) && oy + dy * t < ground;
  };
  let last = 0;
  for (let t = 1.5; t < range; t = Math.min(t * 1.12 + 1.5, t + maxStep)) {
    if (below(t)) {
      let lo = last, hi = t;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid; else lo = mid;
      }
      return { length: hi, hit: true };
    }
    if (dy >= 0 && oy + dy * t > ceiling) break;
    last = t;
  }
  return { length: range, hit: false };
}
