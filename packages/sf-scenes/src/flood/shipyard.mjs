import { localProjection } from '../geometry.mjs';
import { SF_MHHW_ABOVE_MSL_M } from './scenarios.mjs';

function projectPoint(projection, point) {
  return projection.scene(projection.eastNorth(point));
}

function makeTransform(cx, cz, headingDeg = 0) {
  const rad = (headingDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return (lx, ly, lz) => [
    cx + lx * cos - lz * sin,
    ly,
    cz + lx * sin + lz * cos,
  ];
}

function pushQuad(positions, a, b, c, d) {
  positions.push(...a, ...b, ...c, ...a, ...c, ...d);
}

/**
 * Append an axis-aligned box in local frame [x0..x1, y0..y1, z0..z1] into `positions`
 * using the supplied local-to-world transform.
 */
function addLocalBox(positions, xf, x0, y0, z0, x1, y1, z1) {
  const p000 = xf(x0, y0, z0);
  const p100 = xf(x1, y0, z0);
  const p110 = xf(x1, y1, z0);
  const p010 = xf(x0, y1, z0);
  const p001 = xf(x0, y0, z1);
  const p101 = xf(x1, y0, z1);
  const p111 = xf(x1, y1, z1);
  const p011 = xf(x0, y1, z1);
  // Top (+Y) & Bottom (-Y)
  pushQuad(positions, p010, p011, p111, p110);
  pushQuad(positions, p000, p100, p101, p001);
  // Front (+Z) & Back (-Z)
  pushQuad(positions, p001, p101, p111, p011);
  pushQuad(positions, p100, p000, p010, p110);
  // Right (+X) & Left (-X)
  pushQuad(positions, p101, p100, p110, p111);
  pushQuad(positions, p000, p001, p011, p010);
}

/**
 * Append a thick 3D beam/strut between two local points `a` and `b` with square cross-section `thickness`.
 */
function addLocalStrut(positions, xf, a, b, thickness = 1.6) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Pick a perpendicular vector
  const ref = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let vx = uy * ref[2] - uz * ref[1];
  let vy = uz * ref[0] - ux * ref[2];
  let vz = ux * ref[1] - uy * ref[0];
  const vLen = Math.hypot(vx, vy, vz) || 1;
  const half = thickness / 2;
  vx = (vx / vLen) * half;
  vy = (vy / vLen) * half;
  vz = (vz / vLen) * half;
  const wx = (uy * vz - uz * vy);
  const wy = (uz * vx - ux * vz);
  const wz = (ux * vy - uy * vx);

  const ring = (pt) => [
    xf(pt[0] - vx - wx, pt[1] - vy - wy, pt[2] - vz - wz),
    xf(pt[0] + vx - wx, pt[1] + vy - wy, pt[2] + vz - wz),
    xf(pt[0] + vx + wx, pt[1] + vy + wy, pt[2] + vz + wz),
    xf(pt[0] - vx + wx, pt[1] - vy + wy, pt[2] - vz + wz),
  ];
  const r0 = ring(a);
  const r1 = ring(b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushQuad(positions, r0[i], r0[j], r1[j], r1[i]);
  }
  pushQuad(positions, r0[3], r0[2], r0[1], r0[0]);
  pushQuad(positions, r1[0], r1[1], r1[2], r1[3]);
}

/**
 * Append a ship hull prism with a tapered bow at +X and flat transom stern at -X.
 */
function addShipHull(positions, xf, length, beam, y0, y1) {
  const halfL = length / 2;
  const halfB = beam / 2;
  const bowShoulder = halfL * 0.62;
  // 5-vertex deck ring (CCW in XZ from above)
  const pts = [
    [-halfL, -halfB],
    [bowShoulder, -halfB],
    [halfL, 0],
    [bowShoulder, halfB],
    [-halfL, halfB],
  ];
  const bot = pts.map(([x, z]) => xf(x, y0, z));
  const top = pts.map(([x, z]) => xf(x, y1, z));
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    pushQuad(positions, bot[i], bot[j], top[j], top[i]);
  }
  // Top deck fan from stern-center
  for (let i = 1; i < pts.length - 1; i++) {
    positions.push(...top[0], ...top[i + 1], ...top[i]);
    positions.push(...bot[0], ...bot[i], ...bot[i + 1]);
  }
}

function makePart(name, positions, color, anchor, extra = {}) {
  return {
    name,
    color,
    geometry: { primitive: 'mesh', positions },
    center: anchor,
    terrainSolidAnchor: anchor,
    ...extra,
  };
}

/**
 * Iconic Hunters Point 450-ton Regulating Gantry Crane (Drydock 4 / Pier 4):
 * twin-legged steel portal truss, cantilevered overhead bridge girders, diagonal bracing,
 * safety-yellow operator cab/trolley hoist, and concrete rail footings.
 */
function buildGantryCrane(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    spanM = 118,
    portalWidthM = 34,
    legSpacingM = 62,
    heightM = 52,
    steelColor = '#3b5d7a',
    accentColor = '#eab308',
    baseColor = '#94a3b8',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const halfSpan = spanM / 2;
  const halfW = portalWidthM / 2;
  const halfLeg = legSpacingM / 2;
  const deckY = heightM - 10;

  const basePos = [];
  const steelPos = [];
  const accentPos = [];

  // Concrete rail footings beneath each portal leg pair (outside the straddled drydock walls)
  addLocalBox(basePos, xf, -halfLeg - 3.5, 0, -halfW - 6, -halfLeg + 3.5, 3.2, halfW + 6);
  addLocalBox(basePos, xf, halfLeg - 3.5, 0, -halfW - 6, halfLeg + 3.5, 3.2, halfW + 6);

  // Four main portal legs (tapered slightly inward via struts + solid corner posts)
  const legW = 2.4;
  for (const sx of [-1, 1]) {
    const lx = sx * halfLeg;
    for (const sz of [-1, 1]) {
      const lz = sz * halfW;
      addLocalBox(steelPos, xf, lx - legW, 3, lz - legW, lx + legW, deckY + 2, lz + legW);
    }
    // Portal end-frame crossbeams and X-bracing
    addLocalBox(steelPos, xf, lx - 1.8, deckY - 3, -halfW, lx + 1.8, deckY + 2, halfW);
    addLocalBox(steelPos, xf, lx - 1.4, deckY * 0.48, -halfW, lx + 1.4, deckY * 0.48 + 2.4, halfW);
    addLocalStrut(steelPos, xf, [lx, 3.5, -halfW], [lx, deckY * 0.48, halfW], 1.7);
    addLocalStrut(steelPos, xf, [lx, 3.5, halfW], [lx, deckY * 0.48, -halfW], 1.7);
    addLocalStrut(steelPos, xf, [lx, deckY * 0.5, -halfW], [lx, deckY, halfW], 1.7);
    addLocalStrut(steelPos, xf, [lx, deckY * 0.5, halfW], [lx, deckY, -halfW], 1.7);
    // Cantilever knee braces supporting the overhanging bridge arms
    addLocalStrut(steelPos, xf, [lx, deckY * 0.58, -halfW], [sx * (halfSpan - 8), deckY + 1, -halfW], 1.9);
    addLocalStrut(steelPos, xf, [lx, deckY * 0.58, halfW], [sx * (halfSpan - 8), deckY + 1, halfW], 1.9);
  }

  // Twin overhead box-girder bridge beams (full 118 m cantilevered span)
  for (const sz of [-1, 1]) {
    const lz = sz * (halfW - 1.5);
    addLocalBox(steelPos, xf, -halfSpan, deckY, lz - 2.4, halfSpan, heightM, lz + 2.4);
  }
  // Longitudinal cross-ties and upper truss walkway between the twin girders
  for (let x = -halfSpan + 6; x <= halfSpan - 6; x += 14) {
    addLocalBox(steelPos, xf, x - 1.1, heightM - 2.2, -halfW + 1.5, x + 1.1, heightM, halfW - 1.5);
    addLocalBox(steelPos, xf, x - 0.9, deckY, -halfW + 1.5, x + 0.9, deckY + 1.8, halfW - 1.5);
  }
  // Upper machinery penthouse on top of the bridge
  addLocalBox(steelPos, xf, -14, heightM, -8, 14, heightM + 6.5, 8);

  // Safety-yellow trolley hoist house, operator cab, and hanging hook block
  addLocalBox(accentPos, xf, -9, deckY - 6.5, -6, 9, deckY + 0.5, 6);
  addLocalBox(accentPos, xf, -13, deckY - 9.5, -3.5, -6, deckY - 4.5, 3.5);
  // Twin hoist cables and lower spreader hook block
  addLocalStrut(steelPos, xf, [-3.5, deckY - 6.5, -2.5], [-3.5, 16, -2.5], 0.8);
  addLocalStrut(steelPos, xf, [3.5, deckY - 6.5, 2.5], [3.5, 16, 2.5], 0.8);
  addLocalBox(accentPos, xf, -5, 13, -3.5, 5, 16.5, 3.5);

  const minElev = options.minElevationM ?? 0.25;
  return [
    makePart(`${id}-footings`, basePos, baseColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-truss`, steelPos, steelColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-cab`, accentPos, accentColor, anchor, { terrainMinElevationM: minElev }),
  ];
}

/**
 * Shipyard pier portal / hammerhead jib crane.
 */
function buildPierCrane(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    heightM = 34,
    boomLengthM = 34,
    steelColor = '#2d4f6c',
    cabColor = '#f59e0b',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const steelPos = [];
  const cabPos = [];

  // Four-legged portal gantry pedestal (straddling pier tracks)
  for (const sx of [-4.5, 4.5]) {
    for (const sz of [-4.5, 4.5]) {
      addLocalBox(steelPos, xf, sx - 0.9, 0, sz - 0.9, sx + 0.9, 10, sz + 0.9);
    }
  }
  addLocalBox(steelPos, xf, -5.2, 9, -5.2, 5.2, 11.5, 5.2);
  // Slewing tower + A-frame mast
  addLocalBox(steelPos, xf, -2.8, 11.5, -2.8, 2.8, 19.5, 2.8);
  addLocalStrut(steelPos, xf, [-2.5, 18.5, -2.2], [0, heightM - 6, 0], 1.2);
  addLocalStrut(steelPos, xf, [-2.5, 18.5, 2.2], [0, heightM - 6, 0], 1.2);
  // Angled jib boom reaching out over the pier/vessel
  const boomTip = [boomLengthM * 0.82, heightM, 0];
  addLocalStrut(steelPos, xf, [2.2, 14, -1.6], boomTip, 1.4);
  addLocalStrut(steelPos, xf, [2.2, 14, 1.6], boomTip, 1.4);
  // Backstay cable + counterweight
  addLocalStrut(steelPos, xf, [0, heightM - 6, 0], boomTip, 0.7);
  addLocalStrut(steelPos, xf, [0, heightM - 6, 0], [-10, 16, 0], 0.8);
  addLocalBox(steelPos, xf, -12, 12.5, -3.2, -7.5, 17, 3.2);
  // Hanging hoist line
  addLocalStrut(steelPos, xf, boomTip, [boomTip[0], 10, 0], 0.55);

  // High-visibility safety-orange cab + boom tip hook
  addLocalBox(cabPos, xf, -4.2, 12, -3.4, 4.6, 17.5, 3.4);
  addLocalBox(cabPos, xf, boomTip[0] - 1.5, 8.5, -1.5, boomTip[0] + 1.5, 11, 1.5);

  const minElev = options.minElevationM ?? 0.25;
  return [
    makePart(`${id}-steel`, steelPos, steelColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-cab`, cabPos, cabColor, anchor, { terrainMinElevationM: minElev }),
  ];
}

/**
 * Concrete drydock basin with stepped quay walls, caisson gate, and recessed floor.
 */
function buildDrydock(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    lengthM = 190,
    widthM = 40,
    wallWidthM = 6.5,
    wallHeightM = 4.2,
    concreteColor = '#b0aba2',
    basinColor = '#1e3246',
    gateColor = '#334155',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const halfL = lengthM / 2;
  const halfW = widthM / 2;

  const wallPos = [];
  const basinPos = [];
  const gatePos = [];

  // Left and right concrete quay walls + landward headwall
  addLocalBox(wallPos, xf, -halfL, 0, -halfW - wallWidthM, halfL, wallHeightM, -halfW);
  addLocalBox(wallPos, xf, -halfL, 0, halfW, halfL, wallHeightM, halfW + wallWidthM);
  addLocalBox(wallPos, xf, -halfL - wallWidthM, 0, -halfW - wallWidthM, -halfL, wallHeightM, halfW + wallWidthM);
  // Dark recessed basin floor
  addLocalBox(basinPos, xf, -halfL, 0.2, -halfW, halfL, 1.1, halfW);
  // Steel caisson gate at the bayward end (+X)
  addLocalBox(gatePos, xf, halfL - 3.5, 0.5, -halfW, halfL + 1.5, wallHeightM + 0.8, halfW);

  const minElev = options.minElevationM ?? 0.25;
  return [
    makePart(`${id}-walls`, wallPos, concreteColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-basin`, basinPos, basinColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-gate`, gatePos, gateColor, anchor, { terrainMinElevationM: minElev }),
  ];
}

/**
 * Moored naval / cargo ship with tapered bow, red waterline, haze-gray hull,
 * stepped white deckhouse superstructure, bridge windows, funnel, and mast.
 */
function buildShip(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    lengthM = 128,
    beamM = 19,
    waterlineM = SF_MHHW_ABOVE_MSL_M + 0.35,
    hullColor = '#64748b',
    bootColor = '#b91c1c',
    superstructureColor = '#e2e8f0',
    accentColor = '#334155',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);

  const bootPos = [];
  const hullPos = [];
  const deckhousePos = [];
  const accentPos = [];

  addShipHull(bootPos, xf, lengthM, beamM, -1.5, 2.2);
  addShipHull(hullPos, xf, lengthM * 1.01, beamM * 1.02, 2.2, 8.8);

  // Stepped bridge superstructure (slightly aft of midships)
  const aftX = -lengthM * 0.26;
  const fwdX = lengthM * 0.14;
  addLocalBox(deckhousePos, xf, aftX, 8.8, -beamM * 0.38, fwdX, 15.2, beamM * 0.38);
  addLocalBox(deckhousePos, xf, aftX + 6, 15.2, -beamM * 0.30, fwdX - 4, 20.5, beamM * 0.30);
  // Bridge wing & dark windows band
  addLocalBox(accentPos, xf, fwdX - 8, 17.8, -beamM * 0.44, fwdX - 2.5, 19.8, beamM * 0.44);
  // Funnel + radar mast
  addLocalBox(accentPos, xf, aftX + 5, 15.2, -2.4, aftX + 13, 24.5, 2.4);
  addLocalBox(accentPos, xf, fwdX - 11, 20.5, -1.2, fwdX - 8, 31.5, 1.2);
  addLocalBox(accentPos, xf, fwdX - 13, 27.5, -5.5, fwdX - 6, 28.6, 5.5);

  const waterMeta = {
    terrainSolidAnchor: undefined,
    absoluteElevationM: waterlineM,
    geometryElevationM: 0,
  };
  return [
    makePart(`${id}-waterline`, bootPos, bootColor, anchor, waterMeta),
    makePart(`${id}-hull`, hullPos, hullColor, anchor, waterMeta),
    makePart(`${id}-superstructure`, deckhousePos, superstructureColor, anchor, waterMeta),
    makePart(`${id}-mast`, accentPos, accentColor, anchor, waterMeta),
  ];
}

/**
 * Harbor tugboat or container work barge moored near the piers for scale.
 */
function buildTugboat(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    lengthM = 34,
    beamM = 10.5,
    waterlineM = SF_MHHW_ABOVE_MSL_M + 0.35,
    hullColor = '#1f2937',
    cabinColor = '#dc2626',
    wheelhouseColor = '#f8fafc',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const hullPos = [];
  const cabinPos = [];
  const topPos = [];

  addShipHull(hullPos, xf, lengthM, beamM, -1.2, 3.6);
  addLocalBox(cabinPos, xf, -lengthM * 0.22, 3.6, -beamM * 0.34, lengthM * 0.16, 7.6, beamM * 0.34);
  addLocalBox(topPos, xf, -lengthM * 0.12, 7.6, -beamM * 0.26, lengthM * 0.14, 10.8, beamM * 0.26);
  addLocalBox(hullPos, xf, -lengthM * 0.20, 7.6, -1.1, -lengthM * 0.12, 12.2, 1.1);

  const waterMeta = {
    terrainSolidAnchor: undefined,
    absoluteElevationM: waterlineM,
    geometryElevationM: 0,
  };
  return [
    makePart(`${id}-hull`, hullPos, hullColor, anchor, waterMeta),
    makePart(`${id}-cabin`, cabinPos, cabinColor, anchor, waterMeta),
    makePart(`${id}-wheelhouse`, topPos, wheelhouseColor, anchor, waterMeta),
  ];
}

/**
 * Build reusable procedural shipyard landmarks (gantry crane, pier cranes, drydocks,
 * moored ships, and harbor tugboats) from a list of WGS84 feature descriptors.
 */
export function buildShipyardLandmarks(frame, options = {}) {
  const { items = [], prefix = 'shipyard' } = options;
  if (!Array.isArray(items) || !items.length) return [];
  const projection = frame.projection ?? localProjection(frame.origin);
  const meshes = [];
  for (const item of items) {
    if (!item?.coordinates) continue;
    const anchor = projectPoint(projection, item.coordinates);
    const id = `${prefix}-${item.id ?? meshes.length}`;
    if (item.kind === 'gantry-crane') {
      meshes.push(...buildGantryCrane(id, anchor, item));
    } else if (item.kind === 'pier-crane') {
      meshes.push(...buildPierCrane(id, anchor, item));
    } else if (item.kind === 'drydock') {
      meshes.push(...buildDrydock(id, anchor, item));
    } else if (item.kind === 'ship') {
      meshes.push(...buildShip(id, anchor, item));
    } else if (item.kind === 'tugboat') {
      meshes.push(...buildTugboat(id, anchor, item));
    }
  }
  return meshes;
}
