import { geometryBounds } from '../meshes.mjs';
import {
  applyMat4,
  chamferedRectRing,
  facetedBox,
  facetedPrism,
  mat4FromTRS,
  mat4Multiply,
  mat4RotateY,
  mat4Translate,
  mergeMeshes,
  signedMeshVolume,
  transformMesh,
  triangleCount,
} from '../characters/mesh.mjs';
import {
  ARCHETYPES,
  BODY_STYLES,
  LIVERY_STYLES,
  LIVERY_VARIANTS,
  PALETTES,
  ROOF_STYLES,
  SELF_DRIVING_CARS,
  SPOILER_STYLES,
  WHEEL_STYLES,
} from './catalog.mjs';
import { highRoofVan } from './high-roof-van.mjs';
import { buildVehicleOccupants, vehicleSeatLayout } from './vehicle-occupants.mjs';
import { carAxles, carHalfTrack } from './car-wheel-layout.mjs';
import { resolveCarSuspension } from './car-suspension.mjs';
import { CONVERTIBLE_COLORS, convertibleCabin } from './convertible.mjs';
import { SENSOR_RIGS } from './sensors.mjs';
import { buildFastbackArch, buildFastbackGreenhouse, buildFastbackInterior, buildFastbackStripes, buildFastbackTrim, buildRobotaxiMarks } from './ev-fastback.mjs';
import { buildDelorean } from './delorean.mjs';
import { carDoorLayout, partitionCarDoors } from './car-doors.mjs';
import { buildLaserRack } from './laser-rack.mjs';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const VALID_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEG = Math.PI / 180;

// Matte, non-PBR-looking finishes: painted panels, dull chrome, flat glass.
const MATERIAL_FINISH = {
  paint: { roughness: 0.78 },
  paintShade: { roughness: 0.86 },
  accent: { roughness: 0.8 },
  vinyl: { roughness: 0.94 },
  trim: { roughness: 0.9 },
  chrome: { roughness: 0.5, metalness: 0.5 },
  glass: { roughness: 0.6, metalness: 0.1 },
  tire: { roughness: 0.96 },
  hub: { roughness: 0.62, metalness: 0.35 },
  whitewall: { roughness: 0.9 },
  light: { roughness: 0.55 },
  tail: { roughness: 0.6 },
  signal: { roughness: 0.6 },
  plate: { roughness: 0.85 },
  interior: { roughness: 0.94 },
  sign: { roughness: 0.7 },
  shadow: { roughness: 1 },
  laserHousing: { roughness: 0.7, metalness: 0.2 },
  laserLens: { roughness: 0.5, metalness: 0.4 },
};

const BODY_DIMENSIONS = ['lengthM', 'widthM', 'heightM', 'wheelbaseM', 'wheelRadiusM', 'wheelWidthM', 'clearanceM'];

function assertChoice(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw new Error(`Unknown vehicle ${label}: ${value} (expected one of ${allowed.join(', ')})`);
  }
}

export function resolveVehicleSpec(options = {}) {
  const archetypeName = options.archetype ?? 'sunset-sedan';
  const preset = ARCHETYPES[archetypeName];
  if (!preset) throw new Error(`Unknown vehicle archetype: ${archetypeName}`);

  const id = options.id ?? archetypeName;
  if (typeof id !== 'string' || !VALID_ID.test(id)) throw new Error(`Invalid vehicle id: ${id}`);

  const bodySource = options.body ?? preset.body;
  const bodyPreset = typeof bodySource === 'string' ? BODY_STYLES[bodySource] : bodySource;
  if (!bodyPreset) throw new Error(`Unknown vehicle body: ${bodySource}`);
  const scale = options.scale ?? 1;
  if (!Number.isFinite(scale) || scale < 0.5 || scale > 2) {
    throw new Error(`Vehicle scale must be between 0.5 and 2, got ${scale}`);
  }
  const body = { ...bodyPreset };
  const glassOpacity = options.glassOpacity ?? 0.23;
  if (!Number.isFinite(glassOpacity) || glassOpacity < 0 || glassOpacity > 1) {
    throw new Error('Vehicle glassOpacity must be between 0 and 1');
  }
  for (const key of BODY_DIMENSIONS) {
    const value = options[key] ?? bodyPreset[key];
    if (!Number.isFinite(value) || value <= 0) throw new Error(`Vehicle ${key} must be a positive number, got ${value}`);
    body[key] = value;
  }
  if (body.wheelbaseM + 2 * body.wheelRadiusM > body.lengthM) {
    throw new Error(`Vehicle wheelbaseM ${body.wheelbaseM} does not fit lengthM ${body.lengthM}`);
  }

  const paletteSource = options.palette ?? preset.palette;
  const basePalette = typeof paletteSource === 'string' ? PALETTES[paletteSource] : paletteSource;
  if (!basePalette) throw new Error(`Unknown vehicle palette: ${paletteSource}`);
  const livery = options.livery ?? preset.livery;
  const variant = LIVERY_VARIANTS[archetypeName]?.[livery];
  const palette = { vinyl: '#e6dfcf', sensorShell: '#c7cfd1', sensorLens: '#263741', badge: '#32a5dd', glass: '#73869b',
    laserHousing: '#121417', laserLens: '#1d2c36',
    ...PALETTES['fog-sedan'], ...(body.cabin?.fastback ? PALETTES['waymo-pearl'] : {}),
    ...(body.fascia === 'delorean' && {
      seat: PALETTES['delorean-stainless'].seat, seatLight: PALETTES['delorean-stainless'].seatLight,
      cabinLight: PALETTES['delorean-stainless'].cabinLight,
    }),
    ...basePalette, ...variant, ...(options.colors ?? {}) };
  for (const [slot, hex] of Object.entries(palette)) {
    if (typeof hex !== 'string' || !HEX_COLOR.test(hex)) throw new Error(`Invalid hex color for palette.${slot}: ${hex}`);
  }

  const wheels = options.wheels ?? preset.wheels;
  const roof = options.roof ?? preset.roof;
  const spoiler = options.spoiler ?? preset.spoiler;
  const sensors = options.sensors ?? preset.sensors ?? 'none';
  assertChoice(wheels, WHEEL_STYLES, 'wheels');
  assertChoice(livery, [...LIVERY_STYLES, ...Object.keys(LIVERY_VARIANTS[archetypeName] ?? {})], 'livery');
  assertChoice(roof, ROOF_STYLES, 'roof');
  assertChoice(spoiler, SPOILER_STYLES, 'spoiler');
  assertChoice(sensors, ['none', ...Object.keys(SENSOR_RIGS)], 'sensors');
  if (sensors !== 'none' && (body.kind !== 'car' || body.windows === 'open')) {
    throw new Error('Vehicle sensors require a closed car body');
  }

  const position = options.position ?? [0, 0];
  if (!Array.isArray(position) || position.length !== 2 || !position.every(Number.isFinite)) {
    throw new Error('Vehicle position must be a finite [x, z] pair');
  }
  const baseY = options.baseY ?? 0;
  const yawDeg = options.yawDeg ?? 0;
  const steerDeg = options.steerDeg ?? 0;
  const rideHeightM = options.rideHeightM ?? preset.rideHeightM ?? 0;
  if (![baseY, yawDeg, steerDeg, rideHeightM].every(Number.isFinite)) {
    throw new Error('Vehicle baseY, yawDeg, steerDeg and rideHeightM must be finite numbers');
  }
  if (Math.abs(steerDeg) > 40) throw new Error(`Vehicle steerDeg must be within ±40, got ${steerDeg}`);

  return {
    id,
    archetype: archetypeName,
    body,
    ...(body.kind === 'car' && { suspension: resolveCarSuspension(body, options.suspension) }),
    scale,
    palette,
    glassOpacity,
    wheels,
    livery,
    roof,
    spoiler,
    sensors,
    hoodScoop: options.hoodScoop ?? preset.hoodScoop ?? false,
    blobShadow: options.blobShadow ?? true,
    occupants: options.occupants ?? body.kind === 'car',
    driverless: options.driverless ?? SELF_DRIVING_CARS.includes(archetypeName),
    seats: vehicleSeatLayout(body, typeof bodySource === 'string' ? bodySource : preset.body, rideHeightM),
    seed: options.seed,
    surfboard: options.surfboard ?? false,
    rideHeightM,
    steerDeg,
    position,
    baseY,
    yawDeg,
  };
}

/* ---------- low-poly helpers (all return closed, outward-wound flat-shaded meshes) ---------- */

function orient(mesh) {
  if (signedMeshVolume(mesh) >= 0) return mesh;
  const indices = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    indices.push(mesh.indices[i], mesh.indices[i + 2], mesh.indices[i + 1]);
  }
  return { primitive: 'mesh', positions: mesh.positions, indices };
}

/** Lofts rings of 3D points (same count per ring, each ring convex) and caps both ends. */
function loftPoints(rings, compact = false) {
  const sides = rings[0].length;
  const positions = [];
  const indices = [];
  for (const ring of rings) for (const p of ring) positions.push(p[0], p[1], p[2]);
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const a0 = s * sides + i;
      const a1 = s * sides + next;
      const b0 = a0 + sides;
      const b1 = a1 + sides;
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }
  for (const [row, flip] of [[0, false], [rings.length - 1, true]]) {
    const ring = rings[row];
    if (compact) {
      const first = row * sides;
      for (let i = 1; i < sides - 1; i++) {
        indices.push(first, first + (flip ? i + 1 : i), first + (flip ? i : i + 1));
      }
      continue;
    }
    const center = positions.length / 3;
    positions.push(...[0, 1, 2].map(k => ring.reduce((sum, p) => sum + p[k], 0) / sides));
    for (let i = 0; i < sides; i++) {
      const a = row * sides + i;
      const b = row * sides + ((i + 1) % sides);
      indices.push(center, flip ? b : a, flip ? a : b);
    }
  }
  return orient({ primitive: 'mesh', positions, indices });
}

const box = (w, h, d, center, rotate) => transformMesh(facetedBox(w, h, d), { translate: center, rotate });
const compactBox = (w, h, d, translate, rotate) => transformMesh(loftPoints([-h / 2, h / 2].map(y => [
  [w / 2, y, d / 2], [-w / 2, y, d / 2], [-w / 2, y, -d / 2], [w / 2, y, -d / 2],
]), true), { translate, rotate });

/** N-gon wheel/disc whose axle runs along X; a vertex points straight down so it sits on the ground. */
function xDisc(radius, width, sides, center) {
  const prism = facetedPrism(radius, radius, radius, radius, width, { sides, origin: 'center' });
  return transformMesh(prism, { translate: center, rotate: [0, 0, 90] });
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Thin painted panel laid on a quad a→b→c→d (u runs a→b, v runs a→d), pushed out along
 * the face normal on the side of `outward`. Used for glass, stripes and other painted detail.
 */
function quadSlab([a, b, c, d], outward, { u = [0, 1], v = [0, 1], thickness = 0.016, compact = false } = {}) {
  const at = (uu, vv) => lerp3(lerp3(a, b, uu), lerp3(d, c, uu), vv);
  const corners = [at(u[0], v[0]), at(u[1], v[0]), at(u[1], v[1]), at(u[0], v[1])];
  let n = norm(cross(sub(corners[1], corners[0]), sub(corners[3], corners[0])));
  if (dot(n, outward) < 0) n = n.map(x => -x);
  const shift = (p, t) => [p[0] + n[0] * t, p[1] + n[1] * t, p[2] + n[2] * t];
  return loftPoints([corners.map(p => shift(p, -thickness * 0.4)), corners.map(p => shift(p, thickness))], compact);
}

/** Straight low-poly tube between two points. */
function strut(p0, p1, radius, sides = 5, compact = false) {
  const axis = sub(p1, p0);
  const length = Math.hypot(...axis);
  const v = norm(axis);
  const ref = Math.abs(v[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(v, ref));
  const w = cross(u, v);
  const prism = compact ? loftPoints([0, length].map(y => Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides;
    return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
  })), true) : facetedPrism(radius, radius, radius, radius, length, { sides });
  return applyMat4(prism, [
    u[0], v[0], w[0], p0[0],
    u[1], v[1], w[1], p0[1],
    u[2], v[2], w[2], p0[2],
    0, 0, 0, 1,
  ]);
}

/* ---------- wheels ---------- */

function buildWheel(add, spec, { radius, width, side, hubOffset }) {
  const s = side || 1;
  add('tire', xDisc(radius, width, 10, [0, 0, 0]));
  const faces = side === 0 ? [-1, 1] : [s];
  for (const f of faces) {
    const x = f * (hubOffset ?? width / 2);
    if (spec.wheels === 'turbine') {
      const rim = spec.body.rimRadiusM ?? radius * 0.66;
      add('trim', xDisc(rim, 0.016, 12, [x + f * 0.010, 0, 0]));
      const point = (r, a) => [x + f * 0.022, r * Math.cos(a), r * Math.sin(a)];
      for (let i = 0; i < 10; i++) {
        const a = 2 * Math.PI * i / 10;
        const end = a + f * 0.11;
        add('hub', orient({
          primitive: 'mesh',
          positions: [...point(rim * 0.30, a), ...point(rim * 0.96, end - 0.065), ...point(rim * 0.96, end + 0.065),
            x + f * 0.010, rim * 0.56 * Math.cos(a), rim * 0.56 * Math.sin(a)],
          indices: [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0],
        }));
      }
      add('chrome', xDisc(rim * 0.34, 0.02, 8, [x + f * 0.024, 0, 0]));
      continue;
    }
    if (spec.wheels === 'whitewall' || spec.wheels === 'wire') {
      add('whitewall', xDisc(radius * 0.84, 0.014, 10, [x + f * 0.005, 0, 0]));
    }
    const hubR = { steel: 0.56, wire: 0.66, mag: 0.68, whitewall: 0.58 }[spec.wheels];
    add(spec.wheels === 'wire' ? 'chrome' : 'hub', xDisc(spec.body.rimRadiusM ?? radius * hubR, 0.02, 8, [x + f * 0.014, 0, 0]));
    const capSlot = { steel: 'chrome', wire: 'accent', mag: 'trim', whitewall: 'chrome' }[spec.wheels];
    const capR = { steel: 0.3, wire: 0.17, mag: 0.26, whitewall: 0.34 }[spec.wheels];
    add(capSlot, xDisc(radius * capR, 0.02, 6, [x + f * 0.026, 0, 0]));
  }
}

/* ---------- four-wheel bodies ---------- */

function buildStockCarBody(add, { b, halfW, y0, hood, belt, deck, top, zR, zF, sillY,
  z1, zr0, zr1, zf1, zf0, z4, noseTop, bx, tx }, spec) {
  // Hull: 8-point cross-sections from tail to nose, with the classic angular shoulder chamfer.
  const fastback = b.cabin.fastback;
  const section = (z, w, yb, yt, floor = yt) => {
    const ch = 0.05;
    const wb = w * 0.9;
    const wt = w * 0.985;
    return [
      [-wb, yb, z], [wb, yb, z], [w, sillY, z], [wt, yt - ch, z],
      [wt - ch, yt, z],
      ...(fastback ? [[wt * 0.84, floor, z], [-wt * 0.84, floor, z]] : []),
      [-(wt - ch), yt, z], [-wt, yt - ch, z], [-w, sillY, z],
    ];
  };
  const aft = [section(zR, halfW * b.tailTaper, y0 + 0.1, deck - (fastback ? 0.035 : 0.1)),
    section(z1, halfW * 0.995, y0, deck)];
  const fore = [section(z4, halfW * 0.995, y0, noseTop), section(zF, halfW * b.noseTaper, y0 + 0.1, hood - 0.14)];
  const open = b.windows === 'open';
  if (open) {
    add('paint', loftPoints([...aft, section(zr0, halfW, y0, belt)]));
    add('paint', loftPoints([section(zf0, halfW, y0, belt), ...fore]));
    convertibleCabin(add, { halfW, y0, belt, top, zr0, zf0, zf1, bx, tx, spec },
      { box, loftPoints, quadSlab, strut });
  } else {
    const floor = fastback ? belt - 0.34 : belt;
    add('paint', loftPoints([...aft, section(zr0, halfW, y0, fastback ? deck - 0.016 : belt, floor),
      section(zf0, halfW, y0, belt, floor), ...fore]));
    if (fastback && spec.livery === 'racing-stripes') {
      buildFastbackStripes(add, [[zf0, floor], [z4, noseTop]], 0, quadSlab);
      buildFastbackStripes(add, [[zR, deck - 0.035], [z1, deck]], 0, quadSlab);
    }
  }

  // Baked lower-body shade band painted onto the rocker panels.
  for (const s of [-1, 1]) {
    add('paintShade', quadSlab([
      [s * halfW * 0.9, y0, z1], [s * halfW * 0.9, y0, z4], [s * halfW, sillY, z4], [s * halfW, sillY, z1],
    ], [s, 0, 0], { thickness: 0.012 }));
  }

  if (fastback) {
    const roofSlope = buildFastbackGreenhouse(add, {
      b, belt, deck, top, bx, tx, zR, zF, zr0, zf0, roof: spec.roof, livery: spec.livery,
    }, { loftPoints, quadSlab });
    buildFastbackInterior(add, { belt, top, bx, zf1, roofSlope }, { box: compactBox, loftPoints, strut });
  } else if (!open) buildGreenhouse(add, { b, belt, top, zr0, zr1, zf0, zf1, bx, tx });
  for (const s of [-1, 1]) {
    if (!fastback) add('paint', box(0.1, 0.09, 0.07, [s * (bx + 0.06), belt + 0.07, zf0 - 0.1]));
    const seams = b.windows === 'panel' ? [zf0 - 0.04, zf0 - 1.05] : open ? [zf0 - 0.04, zr0 + 0.06] : [zf0 - 0.04, (zf0 + zr0) / 2, zr0 + 0.06];
    const detailBox = fastback ? compactBox : box;
    for (const z of seams) add('trim', detailBox(0.02, belt - sillY - 0.05, 0.016, [s * halfW * 0.992, (belt + sillY) / 2 - 0.02, z]));
    for (const z of seams.slice(0, -1)) add('chrome', detailBox(0.024, 0.03, 0.13, [s * halfW * 0.995, belt - 0.12, z - 0.16]));
  }
  if (b.fascia === 'ev-fastback') {
    buildFastbackTrim(add, { halfW, hood, deck, belt, y0, zR, zF,
      noseW: halfW * b.noseTaper, tailW: halfW * b.tailTaper }, { box: compactBox, loftPoints, strut });
  } else {
    buildCarLamps(add, { b, halfW, y0, hood, deck, zR, zF, open });
  }
}

function buildGreenhouse(add, { b, belt, top, zr0, zr1, zf0, zf1, bx, tx }) {
  const gy = belt - 0.02;
  add('paint', quadSlab([[-tx, top, zr1], [tx, top, zr1], [tx, top, zf1], [-tx, top, zf1]],
    [0, 1, 0], { thickness: 0.01, compact: true }));
  const glaze = (quad, outward, panes, v) => {
    const panel = (slot, u, v) => add(slot, quadSlab(quad, outward, { u, v, compact: true }));
    panel('paint', [0, 1], [0, v[0]]);
    panel('paint', [0, 1], [v[1], 1]);
    let edge = 0;
    for (const u of panes) {
      panel('paint', [edge, u[0]], v);
      panel('glass', u, v);
      edge = u[1];
    }
    panel('paint', [edge, 1], v);
  };
  glaze([[-bx, gy, zf0], [bx, gy, zf0], [tx, top, zf1], [-tx, top, zf1]], [0, 0, 1],
    [[0.06, 0.94]], [0.1, 0.9]);
  const rearQuad = [[-bx, gy, zr0], [bx, gy, zr0], [tx, top, zr1], [-tx, top, zr1]];
  if (b.windows === 'panel') glaze(rearQuad, [0, 0, -1], [[0.1, 0.9]], [0.42, 0.86]);
  else glaze(rearQuad, [0, 0, -1], [[0.07, 0.93]], [0.12, 0.88]);
  const panes = {
    full: [[0.06, 0.47], [0.53, 0.95]],
    coupe: [[0.1, 0.36], [0.42, 0.95]],
    panel: [[0.8, 0.97]],
  }[b.windows] ?? [[0.06, 0.95]];
  for (const s of [-1, 1]) {
    const sideQuad = [[s * bx, gy, zr0], [s * bx, gy, zf0], [s * tx, top, zf1], [s * tx, top, zr1]];
    glaze(sideQuad, [s, 0, 0], panes, [0.14, 0.86]);
    const size = top - belt;
    const z = (zf1 + zr1) / 2;
    add('interior', compactBox(tx * 0.57, size * 0.65, 0.14, [s * tx * 0.49, belt + size * 0.28, z], [-9, 0, 0]));
    if (b.windows !== 'panel') {
      add('interior', compactBox(tx * 0.57, size * 0.59, 0.14,
        [s * tx * 0.49, belt + size * 0.24, zr0 + (z - zr0) * 0.43], [-9, 0, 0]));
    }
  }
  add('trim', compactBox(bx * 1.56, 0.06, 0.22, [0, belt + 0.026, zf0 - 0.14]));
}

function buildCarLamps(add, { b, halfW, y0, hood, deck, zR, zF, open }) {
  const noseW = halfW * b.noseTaper;
  const tailW = halfW * b.tailTaper;
  add('chrome', box(noseW * 2.04, 0.13, 0.14, [0, y0 + 0.16, zF + 0.02]));
  add('chrome', box(tailW * 2.04, 0.13, 0.14, [0, y0 + 0.16, zR - 0.02]));
  if (open) add('chrome', box(tailW * 1.99, 0.045, 0.03, [0, deck - 0.31, zR - 0.014]));
  const lampY = hood - 0.25;
  add('trim', box(noseW * 1.16, 0.15, 0.03, [0, lampY, zF + 0.004]));
  const quadLamps = b.lengthM > 5.2;
  for (const s of [-1, 1]) {
    if (quadLamps) {
      for (const k of [0.6, 0.84]) add('light', box(0.17, 0.13, 0.04, [s * noseW * k, lampY, zF + 0.012]));
    } else {
      add('light', box(0.3, 0.14, 0.04, [s * noseW * 0.74, lampY, zF + 0.012]));
    }
    add('signal', box(0.16, 0.05, 0.03, [s * noseW * 0.74, y0 + 0.16, zF + 0.085]));
    if (open) {
      for (const k of [0.60, 0.84]) {
        const center = [s * tailW * k, deck - 0.23, zR - 0.02];
        add('chrome', transformMesh(xDisc(0.108, 0.042, 8, [0, 0, 0]), {
          translate: center, rotate: [0, 90, 0],
        }));
        add('tail', transformMesh(xDisc(0.084, 0.026, 8, [0, 0, 0]), {
          translate: [center[0], center[1], center[2] - 0.023], rotate: [0, 90, 0],
        }));
      }
    } else {
      add('tail', box(0.36, 0.12, 0.04, [s * tailW * 0.7, deck - 0.23, zR - 0.012]));
      add('signal', box(0.1, 0.12, 0.04, [s * (tailW * 0.7 - 0.25), deck - 0.23, zR - 0.011]));
    }
    add('chrome', strut([s * halfW * 0.55, y0 + 0.02, zR + 0.3], [s * halfW * 0.55, y0 + 0.02, zR - 0.06], 0.035, 5));
  }
  add('plate', box(0.32, 0.13, 0.02, [0, y0 + 0.16, zF + 0.095]));
  add('plate', box(0.32, 0.13, 0.02, [0, deck - 0.24, zR - 0.012]));
}

function buildCar(add, spec) {
  const b = spec.body;
  const L = b.lengthM;
  const halfW = b.widthM / 2;
  const lift = spec.rideHeightM;
  const y0 = Math.max(0.06, b.clearanceM + lift);
  const hood = b.hoodM + lift;
  const belt = b.beltM + lift;
  const deck = b.deckM + lift;
  const top = b.heightM + lift;
  const zR = -L / 2;
  const zF = L / 2;
  const sillY = y0 + 0.36 * (belt - y0);
  const at = frac => zR + frac * L;

  const z1 = at(Math.min(0.05, b.cabin.rearBase * 0.6));
  const zr0 = at(b.cabin.rearBase);
  const zr1 = at(b.cabin.rearTop);
  const zf1 = at(b.cabin.frontTop);
  const zf0 = at(b.cabin.frontBase);
  const z4 = zF - 0.06 * L;
  const noseTop = hood - 0.03;
  const bx = halfW * 0.93;
  const tx = halfW * b.roofInset * 0.93;
  const cargo = b.windows === 'cargo';
  const delorean = b.fascia === 'delorean';
  const open = b.windows === 'open';
  const fastback = b.cabin.fastback;
  const [frontZ, rearZ] = carAxles(b);
  if (cargo) {
    for (const { slot, geometry } of highRoofVan({
      length: L, width: b.widthM, height: b.heightM, clearance: y0 - lift,
      axles: [rearZ, frontZ], radius: b.wheelRadiusM, lift, twoTone: spec.livery === 'two-tone',
    })) add(slot, geometry);
  } else if (delorean) {
    buildDelorean(add, { b, halfW, y0, hood, belt, deck, top, zR, zF, zr0, zr1, zf1, zf0, bx, tx,
      frontZ, rearZ, roof: spec.roof }, { box: compactBox, loftPoints, quadSlab, strut, orient });
  } else {
    buildStockCarBody(add, { b, halfW, y0, hood, belt, deck, top, zR, zF, sillY,
      z1, zr0, zr1, zf1, zf0, z4, noseTop, bx, tx }, spec);
  }

  // Wheels with dark painted arches.
  const rearScale = b.rearWheelScale ?? 1;
  for (const [z, scale, steer] of [[frontZ, 1, spec.steerDeg], [rearZ, rearScale, 0]]) {
    const r = b.wheelRadiusM * scale;
    const width = b.wheelWidthM * scale;
    const archR = r * 1.2;
    for (const s of [-1, 1]) {
      if (fastback) {
        buildFastbackArch(add, s, { halfW, y0, z, radius: r }, { loftPoints });
      } else if (!cargo && !delorean) {
        const arch = [[z + archR, y0 + 0.005]];
        for (let i = 0; i <= 5; i++) {
          const a = (Math.PI * i) / 5;
          arch.push([z + archR * Math.cos(a), r + archR * Math.sin(a)]);
        }
        arch.push([z - archR, y0 + 0.005]);
        add('shadow', loftPoints([
          arch.map(([pz, py]) => [s * (halfW - 0.3), py, pz]),
          arch.map(([pz, py]) => [s * (halfW + 0.004), py, pz]),
        ]));
      }
      const local = [];
      buildWheel((slot, mesh) => local.push([slot, mesh]), spec, { radius: r, width, side: s });
      const m = mat4FromTRS({ translate: [s * carHalfTrack(b, width), r, z], rotate: [0, steer, 0] });
      for (const [slot, mesh] of local) add(slot, applyMat4(mesh, m), 'wheels');
    }
  }

  // Livery: painted-on detail geometry.
  if (b.fascia === 'ev-fastback' && ['waymo', 'waymo-blue'].includes(spec.livery)) {
    buildRobotaxiMarks(add, { halfW, sillY, belt, zf0, zr0, deck, hood, zR, zF }, { strut });
  }
  const stripe = (x0, x1) => {
    add('accent', quadSlab([[x0, belt, zf0], [x1, belt, zf0], [x1, noseTop, z4], [x0, noseTop, z4]], [0, 1, 0], { thickness: 0.01 }));
    if (!open) add('accent', quadSlab([[x0, top, zr1], [x1, top, zr1], [x1, top, zf1], [x0, top, zf1]], [0, 1, 0], { thickness: 0.01 }));
    add('accent', quadSlab([[x0, deck, z1], [x1, deck, z1], [x1, belt, zr0], [x0, belt, zr0]], [0, 1, 0], { thickness: 0.01 }));
  };
  const sideBand = (slot, yc, h, zA, zB) => {
    for (const s of [-1, 1]) add(slot, box(0.024, h, zB - zA, [s * halfW * 0.992, yc, (zA + zB) / 2]));
  };
  if (spec.livery === 'racing-stripes') {
    if (delorean) {
      for (const x of [-0.18, 0.12]) {
        const x1 = x + 0.06;
        for (const [za, ya, zb, yb] of [[zf0, belt, zF - 0.045, hood], [zr1, top, zf1, top]]) {
          add('accent', quadSlab([[x, ya, za], [x1, ya, za], [x1, yb, zb], [x, yb, zb]],
            [0, 1, 0], { thickness: 0.006, compact: true }));
        }
      }
    } else if (!fastback) {
      stripe(-0.3, -0.06);
      stripe(0.06, 0.3);
    }
  } else if (spec.livery === 'pinstripe') {
    sideBand('accent', sillY + (belt - sillY) * 0.55, 0.035, z1 + 0.25, z4 - 0.15);
    sideBand('accent', sillY + (belt - sillY) * 0.42, 0.018, z1 + 0.45, z4 - 0.35);
  } else if (spec.livery === 'two-tone' && !cargo) {
    sideBand('accent', sillY + (belt - sillY) * 0.28, (belt - sillY) * 0.5, z1 + 0.1, z4 - 0.05);
  } else if (spec.livery === 'side-band') {
    sideBand('accent', belt - 0.2, 0.2, z1 + 0.1, z4 - 0.1);
    sideBand('accent', belt - 0.36, 0.05, z1 + 0.1, z4 - 0.1);
  } else if (spec.livery === 'checker') {
    const size = 0.2;
    const count = Math.floor((zf0 - zr0) / size);
    const start = (zf0 + zr0) / 2 - (count * size) / 2;
    for (const s of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const row = i % 2;
        add('accent', box(0.024, size / 2, size, [s * halfW * 0.992, belt - 0.16 - row * (size / 2), start + (i + 0.5) * size]));
      }
    }
  }

  if (spec.hoodScoop) {
    const zc = cargo ? L * 2.55 / 5.90 : (zf0 + z4) / 2;
    const scoopBase = cargo ? b.heightM * 1.31 / 2.60 + lift : hood;
    add('accent', loftPoints([
      [[0.26, scoopBase - 0.04, zc - 0.34], [0.26, scoopBase - 0.04, zc + 0.3], [-0.26, scoopBase - 0.04, zc + 0.3], [-0.26, scoopBase - 0.04, zc - 0.34]],
      [[0.2, scoopBase + 0.09, zc - 0.3], [0.2, scoopBase + 0.06, zc + 0.2], [-0.2, scoopBase + 0.06, zc + 0.2], [-0.2, scoopBase + 0.09, zc - 0.3]],
    ]));
  }

  const tailW = halfW * (cargo ? 0.78 : b.tailTaper);
  const spoilerBase = cargo ? top - 0.07 : deck;
  if (spec.spoiler === 'ducktail') {
    add('paint', box(tailW * 1.9, 0.05, 0.26, [0, spoilerBase + 0.035, zR + 0.13], [14, 0, 0]));
  } else if (spec.spoiler === 'wing') {
    for (const s of [-1, 1]) add('trim', box(0.04, 0.2, 0.1, [s * tailW * 0.7, spoilerBase + 0.1, zR + 0.2]));
    add('trim', box(tailW * 2, 0.035, 0.24, [0, spoilerBase + 0.21, zR + 0.18], [8, 0, 0]));
  }

  const roofZ = fastback ? zf1 : (zr1 + zf1) / 2;
  if (open) return { footprint: [halfW, L / 2] };
  if (spec.sensors !== 'none') SENSOR_RIGS[spec.sensors](add, { top, roofZ, tx, bx, belt, zr0, zr1, zf0, zf1,
    deck, hood, zR, zF, tailW, frontZ, halfW, fastback });
  if (spec.roof === 'vinyl' && !fastback && !delorean) {
    add('vinyl', quadSlab([[-tx, top, zr1], [tx, top, zr1], [tx, top, zf1], [-tx, top, zf1]], [0, 1, 0], { thickness: 0.02 }));
  } else if (spec.roof === 'taxi-sign') {
    add('trim', box(0.5, 0.03, 0.2, [0, top + 0.015, roofZ + 0.1]));
    add('sign', box(0.44, 0.14, 0.15, [0, top + 0.1, roofZ + 0.1]));
    add('accent', box(0.3, 0.05, 0.16, [0, top + 0.1, roofZ + 0.1]));
  } else if (spec.roof === 'laser-rack') {
    const span = zf1 - zr1;
    return { footprint: [halfW, L / 2], laserRack: buildLaserRack(add,
      { top, halfWidth: tx, centerZ: roofZ + span * 0.18, length: span }, { box }) };
  } else if (spec.roof === 'rack') {
    const span = (zf1 - zr1) * 0.72;
    for (const s of [-1, 1]) add('trim', box(0.035, 0.035, span, [s * tx * 0.86, top + 0.1, roofZ]));
    for (const k of [-0.5, 0, 0.5]) {
      add('trim', box(tx * 1.8, 0.03, 0.04, [0, top + 0.1, roofZ + k * span]));
      for (const s of [-1, 1]) add('trim', box(0.035, 0.1, 0.04, [s * tx * 0.86, top + 0.04, roofZ + k * span]));
    }
  }

  return { footprint: [halfW, L / 2] };
}

/* ---------- motorcycle ---------- */

function buildBike(add, spec) {
  const b = spec.body;
  const r = b.wheelRadiusM;
  const zf = b.wheelbaseM / 2;
  const zr = -zf;
  const rake = b.rakeDeg * DEG;
  const forkLen = 0.82;
  const head = [0, r + forkLen * Math.cos(rake), zf - forkLen * Math.sin(rake)];
  const seatY = b.seatM;

  // Rear wheel, swingarm and fender.
  const wheel = (z, steerM) => {
    const local = [];
    buildWheel((slot, mesh) => local.push([slot, mesh]), spec, { radius: r, width: b.wheelWidthM, side: 0 });
    const m = mat4Multiply(steerM, mat4Translate(0, r, z));
    for (const [slot, mesh] of local) add(slot, applyMat4(mesh, m));
  };
  const identity = mat4Translate(0, 0, 0);
  wheel(zr, identity);
  for (const s of [-1, 1]) {
    add('trim', strut([s * 0.1, 0.36, -0.12], [s * 0.1, r, zr], 0.028, 4));
    add('chrome', strut([s * 0.1, r, zr], [s * 0.11, seatY - 0.02, zr + 0.28], 0.016, 4));
    add('chrome', strut([s * 0.16, 0.3, 0.2], [s * 0.18, 0.3, zr - 0.12], 0.042, 6));
    add('chrome', strut([s * 0.09, seatY, zr + 0.1], [s * 0.09, seatY + 0.36, zr - 0.02], 0.014, 4));
  }
  add('chrome', box(0.2, 0.02, 0.03, [0, seatY + 0.35, zr - 0.02]));
  add('paint', box(0.18, 0.035, 0.5, [0, 2 * r + 0.05, zr + 0.02], [-6, 0, 0]));
  add('paint', box(0.18, 0.035, 0.26, [0, 2 * r - 0.03, zr - 0.3], [-48, 0, 0]));
  add('tail', box(0.1, 0.06, 0.04, [0, 2 * r - 0.1, zr - 0.41]));
  add('plate', box(0.2, 0.11, 0.015, [0, 2 * r - 0.21, zr - 0.4]));

  // Frame, engine, tank and seat.
  add('trim', strut(head, [0, 0.26, 0.3], 0.03, 5));
  add('trim', strut(head, [0, seatY - 0.06, -0.3], 0.035, 5));
  add('trim', strut([0, 0.26, 0.3], [0, 0.26, -0.2], 0.03, 5));
  add('trim', transformMesh(facetedBox(0.3, 0.3, 0.42, { chamfer: 0.2 }), { translate: [0, 0.4, 0.04] }));
  for (const k of [-1, 1]) {
    add('chrome', strut([0, 0.5, 0.04], [0, 0.78, 0.04 + k * 0.17], 0.085, 6));
  }
  add('hub', xDisc(0.12, 0.36, 8, [0, 0.4, 0.04]));
  const tankY = head[1] - 0.2;
  const tankRing = (z, w, h, y) => [
    [w, y, z], [w * 0.55, y + h, z], [-w * 0.55, y + h, z], [-w, y, z], [-w * 0.6, y - h * 0.7, z], [w * 0.6, y - h * 0.7, z],
  ];
  add('paint', loftPoints([
    tankRing(-0.2, 0.08, 0.05, tankY - 0.06),
    tankRing(0.02, 0.17, 0.11, tankY),
    tankRing(0.3, 0.16, 0.11, tankY + 0.04),
    tankRing(0.46, 0.07, 0.06, tankY + 0.06),
  ]));
  if (spec.livery !== 'none') {
    add('accent', quadSlab([[-0.04, tankY + 0.11, 0.02], [0.04, tankY + 0.11, 0.02], [0.04, tankY + 0.15, 0.3], [-0.04, tankY + 0.15, 0.3]],
      [0, 1, 0], { thickness: 0.012 }));
  }
  add('interior', transformMesh(facetedBox(0.3, 0.09, 0.62, { chamfer: 0.25 }), { translate: [0, seatY + 0.02, -0.42], rotate: [4, 0, 0] }));
  for (const s of [-1, 1]) add('chrome', box(0.16, 0.025, 0.07, [s * 0.2, 0.24, 0.22]));

  // Steered front end: raked forks, wheel, fender, headlight and bars.
  const steerM = mat4Multiply(mat4Translate(0, 0, head[2]), mat4Multiply(mat4RotateY(spec.steerDeg), mat4Translate(0, 0, -head[2])));
  const front = (slot, mesh) => add(slot, applyMat4(mesh, steerM));
  wheel(zf, steerM);
  for (const s of [-1, 1]) {
    front('chrome', strut([s * 0.1, r, zf], [s * 0.1, head[1] + 0.06, head[2] - 0.04], 0.024, 5));
    front('chrome', strut([s * 0.07, head[1] + 0.04, head[2] - 0.02], [s * 0.2, head[1] + b.barRiseM, head[2] - 0.12], 0.016, 4));
    front('trim', strut([s * 0.2, head[1] + b.barRiseM, head[2] - 0.12], [s * 0.4, head[1] + b.barRiseM - 0.02, head[2] - 0.2], 0.02, 5));
    front('chrome', box(0.07, 0.05, 0.02, [s * 0.3, head[1] + b.barRiseM + 0.07, head[2] - 0.15]));
  }
  front('trim', box(0.24, 0.04, 0.07, [0, head[1] + 0.03, head[2] - 0.02]));
  front('paint', box(0.16, 0.03, 0.4, [0, 2 * r + 0.04, zf - 0.02], [8, 0, 0]));
  front('chrome', transformMesh(facetedPrism(0.06, 0.06, 0.1, 0.1, 0.15, { sides: 6 }), {
    translate: [0, head[1] - 0.08, head[2] + 0.1], rotate: [90, 0, 0],
  }));
  front('light', transformMesh(facetedPrism(0.085, 0.085, 0.085, 0.085, 0.02, { sides: 6 }), {
    translate: [0, head[1] - 0.08, head[2] + 0.25], rotate: [90, 0, 0],
  }));

  return { footprint: [0.34, b.lengthM / 2] };
}

/* ---------- public builders ---------- */

export function buildVehicle(options = {}) {
  const spec = resolveVehicleSpec(options);
  const { id, palette, position, baseY, yawDeg, scale } = spec;
  const doorLayout = options.doors && spec.body.kind === 'car' ? carDoorLayout(spec) : undefined;

  const buckets = new Map();
  const bucket = (slot, mesh, part) => {
    if (!mesh || !mesh.indices.length) return;
    const key = `${part}:${slot}`;
    if (!buckets.has(key)) buckets.set(key, { slot, part, list: [] });
    buckets.get(key).list.push(mesh);
  };
  const add = (slot, mesh, part = 'body') => {
    if (doorLayout && part === 'body') {
      for (const [piece, geometry] of partitionCarDoors(mesh, spec, doorLayout)) bucket(slot, geometry, piece);
    } else bucket(slot, mesh, part);
  };
  const { footprint, laserRack } = spec.body.kind === 'bike' ? buildBike(add, spec) : buildCar(add, spec);

  // Grounding pass: tyres rest exactly on baseY whatever the ride height or wheel size.
  let minY = Infinity;
  for (const { list } of buckets.values()) {
    for (const mesh of list) {
      for (let i = 1; i < mesh.positions.length; i += 3) minY = Math.min(minY, mesh.positions[i]);
    }
  }
  if (spec.blobShadow) {
    // PS2-style baked contact shadow under the chassis.
    const ring = chamferedRectRing(footprint[0] * 1.06, footprint[1] * 1.03, 0.3);
    add('shadow', loftPoints([ring.map(([x, z]) => [x, minY, z]), ring.map(([x, z]) => [x, minY + 0.012, z])]), 'ground');
  }

  const worldM = mat4Multiply(
    mat4Translate(position[0], baseY - minY * scale, position[1]),
    mat4Multiply(mat4RotateY(yawDeg), mat4FromTRS({ scale: [scale, scale, scale] })),
  );

  // Shared terrain foundation so placeTerrainLayers seats the vehicle rigidly instead of draping it.
  const [px, pz] = position;
  const cos = Math.cos(yawDeg * DEG);
  const sin = Math.sin(yawDeg * DEG);
  const corner = (x, z) => [px + (x * cos + z * sin) * scale, pz + (-x * sin + z * cos) * scale];
  const [fx, fz] = footprint;
  const foundation = {
    rings: [[corner(-fx, -fz), corner(fx, -fz), corner(fx, fz), corner(-fx, fz), corner(-fx, -fz)]],
    base: baseY,
  };

  const meshes = [];
  for (const { slot, part, list } of buckets.values()) {
    const merged = applyMat4(mergeMeshes(list), worldM);
    const boundsMeters = geometryBounds(merged);
    const [cx, cy, cz] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
    meshes.push({
      name: `${id}${part === 'body' ? '' : `-${part}`}--${slot}`,
      part,
      geometry: merged,
      color: palette[slot] ?? CONVERTIBLE_COLORS[slot],
      ...(slot === 'glass' && { opacity: spec.glassOpacity }),
      ...(MATERIAL_FINISH[slot] ?? { roughness: 0.85 }),
      center: [cx, cz],
      centerY: cy,
      boundsMeters,
      foundation,
    });
  }

  const cabin = buildVehicleOccupants(spec, worldM, foundation, minY);
  meshes.push(...cabin.meshes);
  const doors = doorLayout && Object.fromEntries(Object.entries(doorLayout).map(([name, door]) => {
    const [x, y, z] = door.hinge;
    return [name, { ...door, hinge: [x * scale, baseY + (y - minY) * scale, z * scale],
      centerZ: (z + door.rear) * scale / 2 }];
  }));
  const rack = laserRack && { ...laserRack, mounts: laserRack.mounts.map(mount => ({
    ...mount, position: applyMat4({ positions: mount.position, indices: [] }, worldM).positions,
  })) };
  return { id, spec, meshes, occupants: cabin.occupants, stats: vehicleStats(meshes), ...(doors && { doors }),
    ...(rack && { laserRack: rack }) };
}

export function vehicleStats(meshes) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  let vertices = 0;
  for (const { geometry } of meshes) {
    triangles += triangleCount(geometry);
    vertices += geometry.positions.length / 3;
    const b = geometryBounds(geometry);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], b.min[i]);
      max[i] = Math.max(max[i], b.max[i]);
    }
  }
  return {
    parts: meshes.length,
    triangles,
    vertices,
    bounds: { min, max },
    heightM: max[1] - min[1],
    lengthM: Math.max(max[0] - min[0], max[2] - min[2]),
  };
}

export function buildVehicleLineup(vehicles = [], options = {}) {
  const { baseY = 0, sampleHeight } = options;
  const meshes = [];
  const results = [];
  for (const [index, entry] of vehicles.entries()) {
    const pos = entry.position ?? [(index - (vehicles.length - 1) / 2) * 3.4, 0];
    const y = entry.baseY ?? (sampleHeight ? (sampleHeight(pos[0], pos[1]) ?? baseY) : baseY);
    const built = buildVehicle({ ...entry, id: entry.id ?? `vehicle-${index + 1}`, position: pos, baseY: y });
    meshes.push(...built.meshes);
    results.push(built);
  }
  return { meshes, vehicles: results };
}
