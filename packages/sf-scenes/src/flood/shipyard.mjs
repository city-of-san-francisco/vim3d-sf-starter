import { localProjection } from '../geometry.mjs';
import { SF_MHHW_ABOVE_MSL_M } from './scenarios.mjs';
import { buildNavyBuilding } from './shipyard-buildings.mjs';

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
 * Hunters Point Regunning gantry crane (American Bridge, 1947) on the Gun Mole Pier.
 *
 * Two parallel lattice runway girders about 222 m (730 ft) long cross the pier and cantilever over
 * the water at both ends; each girder stands on two tapered lattice legs set on the pier deck, and
 * end trusses tie the girders into a rectangle. A tapered trapezoidal test frame was added on top
 * in 1967 (Poseidon missile tests).
 *
 * Sourced: 222 m length and ~52 m girder-to-girder width (OSM way 679321259 / DataSF footprint
 * 201006.0000280, 222 x 60 m); runway girders near 52-56 m (DataSF LiDAR median 52.3 m, 2010;
 * published runway-deck figures range 182-207 ft = 55-63 m); overall top near 115 m (DataSF LiDAR
 * max 115.35 m). Capacity is cited as 450 long tons (Wikipedia) and about 630 long tons
 * (1,000,000 lb, 1947 sources); published total heights conflict (160-500 ft).
 * Estimated from photos: leg spacing (~96 m), girder depth (~9 m), leg and frame proportions,
 * and the test frame sitting toward the south-west end.
 */
function buildGantryCrane(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    lengthM = options.spanM ?? 222,
    girderSpacingM = options.portalWidthM ?? 50,
    legSpacingM = 96,
    deckTopM = options.heightM ?? 56,
    girderDepthM = 9,
    panelM = 7.4,
    frameOffsetM = -52,
    frameBaseM = [46, girderSpacingM],
    frameTopWidthM = [10, 8],
    frameTopM = 115,
    steelColor = '#cfc6b3',
    frameColor = '#b4683f',
    accentColor = '#9a3b2b',
    baseColor = '#94a3b8',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const half = lengthM / 2;
  const halfW = girderSpacingM / 2;
  const top = deckTopM, bottom = deckTopM - girderDepthM;
  const chord = 1.5;

  const basePos = [];
  const steelPos = [];
  const framePos = [];
  const accentPos = [];

  // Runway girders: Warren trusses with box chords, verticals at every panel point.
  for (const sz of [-1, 1]) {
    const z = sz * halfW;
    addLocalBox(steelPos, xf, -half, top - chord, z - 2.2, half, top, z + 2.2);
    addLocalBox(steelPos, xf, -half, bottom, z - 2.2, half, bottom + chord, z + 2.2);
    const panels = Math.round(lengthM / panelM);
    const step = lengthM / panels;
    for (let i = 0; i <= panels; i++) {
      const x = -half + i * step;
      addLocalBox(steelPos, xf, x - 0.45, bottom, z - 1.8, x + 0.45, top, z + 1.8);
      if (i < panels) {
        const [ya, yb] = i % 2 ? [bottom + chord, top - chord] : [top - chord, bottom + chord];
        for (const dz of [-1.6, 1.6]) addLocalStrut(steelPos, xf, [x, ya, z + dz], [x + step, yb, z + dz], 0.7);
      }
    }
    // Walkway handrail line along the top chord.
    addLocalBox(steelPos, xf, -half, top + 1.1, z - 2.2, half, top + 1.3, z - 2.0);
  }
  // End trusses and cross frames over the legs tie the two girders together.
  for (const x of [-half, half, -legSpacingM / 2, legSpacingM / 2]) {
    addLocalBox(steelPos, xf, x - 1.2, top - chord, -halfW, x + 1.2, top, halfW);
    addLocalBox(steelPos, xf, x - 1.2, bottom, -halfW, x + 1.2, bottom + chord, halfW);
    addLocalStrut(steelPos, xf, [x, bottom, -halfW], [x, top, 0], 0.8);
    addLocalStrut(steelPos, xf, [x, top, 0], [x, bottom, halfW], 0.8);
  }
  // Light plan bracing between the girders on the cantilevers.
  for (const sx of [-1, 1]) {
    addLocalStrut(steelPos, xf, [sx * legSpacingM / 2, top - 0.6, -halfW], [sx * half, top - 0.6, halfW], 0.6);
    addLocalStrut(steelPos, xf, [sx * legSpacingM / 2, top - 0.6, halfW], [sx * half, top - 0.6, -halfW], 0.6);
  }

  // Four tapered lattice legs: 14 x 8 m at the pier deck, 7 x 5 m under the girder.
  const levels = 6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * legSpacingM / 2, cz = sz * halfW;
      const corner = (t, ix, iz) => {
        const a = 7 - 3.5 * t, b = 4 - 1.5 * t;
        return [cx + ix * a, 3 + t * (bottom - 3), cz + iz * b];
      };
      for (const [ix, iz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        addLocalStrut(steelPos, xf, corner(0, ix, iz), corner(1, ix, iz), 1.1);
      }
      for (let l = 0; l < levels; l++) {
        const t0 = l / levels, t1 = (l + 1) / levels;
        for (const iz of [-1, 1]) {
          addLocalStrut(steelPos, xf, corner(t0, -1, iz), corner(t1, 1, iz), 0.55);
          addLocalStrut(steelPos, xf, corner(t0, 1, iz), corner(t1, -1, iz), 0.55);
        }
        for (const ix of [-1, 1]) {
          addLocalStrut(steelPos, xf, corner(t0, ix, -1), corner(t1, ix, 1), 0.5);
        }
        const [a, b] = [corner(t1, -1, -1), corner(t1, 1, 1)];
        addLocalBox(steelPos, xf, a[0], a[1] - 0.3, a[2], b[0], a[1] + 0.3, b[2]);
      }
      // Concrete pedestal on the pier deck.
      addLocalBox(basePos, xf, cx - 8.5, 0, cz - 5.5, cx + 8.5, 3, cz + 5.5);
    }
  }

  // 1967 trapezoidal test frame: four tapered chords rising from both girders to a cap house.
  const [baseLen, baseWid] = frameBaseM;
  const [capLen, capWid] = frameTopWidthM;
  const capBase = frameTopM - 6;
  const frameCorner = (t, ix, iz) => [
    frameOffsetM + ix * (baseLen / 2 + (capLen / 2 - baseLen / 2) * t),
    top + t * (capBase - top),
    iz * (baseWid / 2 + (capWid / 2 - baseWid / 2) * t),
  ];
  for (const [ix, iz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    addLocalStrut(framePos, xf, frameCorner(0, ix, iz), frameCorner(1, ix, iz), 1.4);
  }
  const frameLevels = 7;
  for (let l = 0; l < frameLevels; l++) {
    const t0 = l / frameLevels, t1 = (l + 1) / frameLevels;
    for (const iz of [-1, 1]) {
      addLocalStrut(framePos, xf, frameCorner(t0, -1, iz), frameCorner(t1, 1, iz), 0.7);
      addLocalStrut(framePos, xf, frameCorner(t0, 1, iz), frameCorner(t1, -1, iz), 0.7);
    }
    for (const ix of [-1, 1]) {
      addLocalStrut(framePos, xf, frameCorner(t0, ix, -1), frameCorner(t1, ix, 1), 0.6);
      addLocalStrut(framePos, xf, frameCorner(t0, ix, 1), frameCorner(t1, ix, -1), 0.6);
    }
    const a = frameCorner(t1, -1, -1), b = frameCorner(t1, 1, 1);
    for (const z of [a[2], b[2]]) addLocalBox(framePos, xf, a[0], a[1] - 0.35, z - 0.35, b[0], a[1] + 0.35, z + 0.35);
    for (const x of [a[0], b[0]]) addLocalBox(framePos, xf, x - 0.35, a[1] - 0.35, a[2], x + 0.35, a[1] + 0.35, b[2]);
  }
  // Cap house / sheave block on top of the frame.
  addLocalBox(framePos, xf, frameOffsetM - capLen / 2 - 1, capBase, -capWid / 2 - 1, frameOffsetM + capLen / 2 + 1, frameTopM, capWid / 2 + 1);

  // Trolley houses riding the runway, and an operator cab hung under one girder.
  addLocalBox(accentPos, xf, 18, top, -halfW - 4, 30, top + 5, -halfW + 4);
  addLocalBox(accentPos, xf, 18, top, halfW - 4, 30, top + 5, halfW + 4);
  addLocalBox(accentPos, xf, -legSpacingM / 2 + 10, bottom - 5, -halfW - 2.5, -legSpacingM / 2 + 17, bottom, -halfW + 2.5);

  const minElev = options.minElevationM ?? 0.25;
  const steel = { terrainMinElevationM: minElev, roughness: 0.8 };
  return [
    makePart(`${id}-footings`, basePos, baseColor, anchor, { terrainMinElevationM: minElev }),
    makePart(`${id}-truss`, steelPos, steelColor, anchor, steel),
    makePart(`${id}-test-frame`, framePos, frameColor, anchor, steel),
    makePart(`${id}-cab`, accentPos, accentColor, anchor, { terrainMinElevationM: minElev }),
  ];
}

/**
 * Rail-mounted portal crane of the kind that ran on the 40 ft (12.2 m) gauge drydock tracks,
 * e.g. the 35-ton Washington portal crane F-4 photographed in a load test (NARA 296820).
 * Proportions (portal clearance, boom length, A-frame) are estimates from that photo.
 */
function buildPortalCrane(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    gaugeM = 12.2,
    portalHeightM = 10.5,
    boomLengthM = 38,
    boomAngleDeg = 52,
    slewDeg = 0,
    steelColor = '#4b5b66',
    houseColor = '#d9d2c2',
  } = options;
  const xf0 = makeTransform(anchor[0], anchor[1], headingDeg);
  const steelPos = [];
  const housePos = [];
  const g = gaugeM / 2, wheelBase = 5;
  // Portal: four legs straddling the rails, sill beams along each rail, top girder ring.
  for (const sx of [-wheelBase, wheelBase]) {
    for (const sz of [-g, g]) {
      addLocalStrut(steelPos, xf0, [sx, 0.8, sz], [sx * 0.55, portalHeightM, sz * 0.55], 1.0);
    }
  }
  for (const sz of [-g, g]) addLocalBox(steelPos, xf0, -wheelBase - 1.5, 0, sz - 0.8, wheelBase + 1.5, 1.4, sz + 0.8);
  addLocalStrut(steelPos, xf0, [-wheelBase * 0.8, portalHeightM * 0.25, -g * 0.9], [-wheelBase * 0.8, portalHeightM * 0.25, g * 0.9], 0.6);
  addLocalStrut(steelPos, xf0, [wheelBase * 0.8, portalHeightM * 0.25, -g * 0.9], [wheelBase * 0.8, portalHeightM * 0.25, g * 0.9], 0.6);
  addLocalBox(steelPos, xf0, -4, portalHeightM - 0.6, -4, 4, portalHeightM + 0.9, 4);
  // Slewing superstructure.
  const xf = makeTransform(anchor[0], anchor[1], headingDeg + slewDeg);
  const deck = portalHeightM + 0.9;
  addLocalBox(housePos, xf, -6, deck, -3.4, 3.5, deck + 5.2, 3.4);
  addLocalBox(housePos, xf, 2.6, deck + 1.2, -2.2, 5.2, deck + 4.4, -0.4);
  addLocalBox(steelPos, xf, -9.5, deck, -3, -6, deck + 4, 3);
  const apex = [-2.5, deck + 14, 0];
  addLocalStrut(steelPos, xf, [-5.5, deck + 5.2, -2.6], apex, 0.7);
  addLocalStrut(steelPos, xf, [-5.5, deck + 5.2, 2.6], apex, 0.7);
  addLocalStrut(steelPos, xf, [1.5, deck + 5.2, -2.6], apex, 0.7);
  addLocalStrut(steelPos, xf, [1.5, deck + 5.2, 2.6], apex, 0.7);
  const rad = (boomAngleDeg * Math.PI) / 180;
  const foot = [3, deck + 1.5, 0];
  const tip = [foot[0] + boomLengthM * Math.cos(rad), foot[1] + boomLengthM * Math.sin(rad), 0];
  for (const dz of [-1.4, 1.4]) addLocalStrut(steelPos, xf, [foot[0], foot[1], dz], [tip[0], tip[1], dz * 0.3], 0.75);
  for (let t = 0.15; t < 0.95; t += 0.14) {
    const p = [foot[0] + (tip[0] - foot[0]) * t, foot[1] + (tip[1] - foot[1]) * t];
    const w = 1.4 * (1 - 0.7 * t);
    addLocalStrut(steelPos, xf, [p[0], p[1], -w], [p[0] + 2.4, p[1] + 2.4 * Math.tan(rad), w * 0.9], 0.3);
  }
  addLocalStrut(steelPos, xf, apex, tip, 0.25);
  addLocalStrut(steelPos, xf, tip, [tip[0], deck - 2, 0], 0.22);
  addLocalBox(housePos, xf, tip[0] - 0.8, deck - 3.5, -0.8, tip[0] + 0.8, deck - 2, 0.8);

  // Lift onto rails that sit on a raised coping (`baseM`).
  const baseM = options.baseM ?? 0;
  for (const positions of [steelPos, housePos]) {
    for (let i = 1; i < positions.length; i += 3) positions[i] += baseM;
  }
  const minElev = options.minElevationM ?? 0.25;
  return [
    makePart(`${id}-steel`, steelPos, steelColor, anchor, { terrainMinElevationM: minElev, roughness: 0.75 }),
    makePart(`${id}-house`, housePos, houseColor, anchor, { terrainMinElevationM: minElev }),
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
 * Concrete graving dock: coping walls around the basin, stepped altars visible below the coping,
 * a floating caisson at the bayward (+X) end, capstans along the coping and, optionally, 40 ft
 * (12.2 m) gauge portal-crane tracks on both sides joined around the head (Drydock 4).
 * `lengthM` / `widthM` are the basin at the coping; `flooded` shows the basin as open water.
 */
function buildDrydock(id, anchor, options = {}) {
  const {
    headingDeg = 0,
    lengthM = 190,
    widthM = 40,
    wallWidthM = 6.5,
    copingM = 0.9,
    altars = 3,
    flooded = false,
    capstans = 0,
    craneTrack,
    concreteColor = '#d6d0c2',
    altarColor = '#8d887d',
    basinColor = '#34393d',
    waterColor = '#1d4a60',
    gateColor = '#3f4a52',
    railColor = '#5d554c',
  } = options;
  const xf = makeTransform(anchor[0], anchor[1], headingDeg);
  const halfL = lengthM / 2;
  const halfW = widthM / 2;

  const wallPos = [];
  const altarPos = [];
  const basinPos = [];
  const gatePos = [];
  const railPos = [];

  // Coping walls on both sides and around the rounded-off head (-X), flush with the yard.
  addLocalBox(wallPos, xf, -halfL - wallWidthM, -1.5, -halfW - wallWidthM, halfL, copingM, -halfW);
  addLocalBox(wallPos, xf, -halfL - wallWidthM, -1.5, halfW, halfL, copingM, halfW + wallWidthM);
  addLocalBox(wallPos, xf, -halfL - wallWidthM, -1.5, -halfW, -halfL, copingM, halfW);
  // The yard terrain does not carve the basin, so the dock reads as an inset above grade: stepped
  // altars (each narrowing the basin ~1.5 m) drop from the coping to a dark floor or water surface.
  const floorY = 0.3;
  const stepDrop = (copingM - floorY) / (altars + 1);
  for (let i = 1; i <= altars; i++) {
    const inset = i * 1.5, y = copingM - i * stepDrop;
    addLocalBox(altarPos, xf, -halfL + inset - 1.5, floorY, -halfW, halfL - 1, y, -halfW + inset);
    addLocalBox(altarPos, xf, -halfL + inset - 1.5, floorY, halfW - inset, halfL - 1, y, halfW);
    addLocalBox(altarPos, xf, -halfL, floorY, -halfW + inset, -halfL + inset, y, halfW - inset);
  }
  addLocalBox(basinPos, xf, -halfL, -1.5, -halfW, halfL, floorY, halfW);
  // Floating caisson closing the bayward end.
  addLocalBox(gatePos, xf, halfL - 1, -1.5, -halfW - 1, halfL + 6, copingM + 0.6, halfW + 1);
  addLocalBox(gatePos, xf, halfL + 0.5, copingM + 0.6, -halfW + 2, halfL + 4.5, copingM + 2.4, halfW - 2);
  // Capstans spaced along both copings.
  for (let i = 0; i < capstans; i++) {
    const x = -halfL + ((i + 0.5) * lengthM) / capstans;
    const side = i % 2 ? 1 : -1;
    addLocalBox(gatePos, xf, x - 0.6, copingM, side * (halfW + 1.4) - 0.6, x + 0.6, copingM + 1.1, side * (halfW + 1.4) + 0.6);
  }
  // Portal-crane trackage: two rails per side, joined around the head.
  if (craneTrack) {
    const gauge = craneTrack.gaugeM ?? 12.2;
    const inner = halfW + (craneTrack.setbackM ?? 2.5);
    for (const side of [-1, 1]) {
      for (const offset of [inner, inner + gauge]) {
        const z = side * offset;
        addLocalBox(railPos, xf, -halfL - wallWidthM - gauge, copingM, z - 0.35, halfL - 2, copingM + 0.25, z + 0.35);
      }
    }
    for (const x of [-halfL - wallWidthM - 2, -halfL - wallWidthM - 2 - gauge]) {
      addLocalBox(railPos, xf, x - 0.35, copingM, -inner - gauge, x + 0.35, copingM + 0.25, inner + gauge);
    }
  }

  // Seat the dock on the yard grade beside it: elevation tiles read the flooded basin as water.
  const copingPoint = xf(0, 0, halfW + wallWidthM + (craneTrack ? 20 : 6));
  const seat = { terrainSolidAnchor: [copingPoint[0], copingPoint[2]], terrainMinElevationM: options.minElevationM ?? 0.25 };
  const meshes = [
    makePart(`${id}-walls`, wallPos, concreteColor, anchor, seat),
    makePart(`${id}-altars`, altarPos, altarColor, anchor, seat),
    makePart(`${id}-basin`, basinPos, flooded ? waterColor : basinColor, anchor,
      { ...seat, ...(flooded && { roughness: 0.15, metalness: 0.1 }) }),
    makePart(`${id}-gate`, gatePos, gateColor, anchor, seat),
  ];
  if (railPos.length) {
    meshes.push(makePart(`${id}-crane-track`, railPos, railColor, anchor, seat));
  }
  return meshes;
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

  // A ship inside a graving dock sits on keel blocks relative to the dock coping, not the bay.
  const docked = options.dockedSinkM !== undefined;
  if (docked) {
    for (const positions of [bootPos, hullPos, deckhousePos, accentPos]) {
      for (let i = 1; i < positions.length; i += 3) positions[i] -= options.dockedSinkM;
    }
  }
  const waterMeta = docked
    ? { terrainSolidAnchor: anchor, terrainMinElevationM: 0.25 }
    : { terrainSolidAnchor: undefined, absoluteElevationM: waterlineM, geometryElevationM: 0 };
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
 * Build reusable procedural shipyard landmarks (Regunning gantry crane, portal and pier cranes,
 * drydocks, footprint-accurate Navy buildings, moored ships, and harbor tugboats) from a list of
 * WGS84 feature descriptors.
 */
export function buildShipyardLandmarks(frame, options = {}) {
  const { items = [], prefix = 'shipyard' } = options;
  if (!Array.isArray(items) || !items.length) return [];
  const projection = frame.projection ?? localProjection(frame.origin);
  const meshes = [];
  for (const item of items) {
    const id = `${prefix}-${item?.id ?? meshes.length}`;
    if (item?.kind === 'navy-building') {
      meshes.push(...buildNavyBuilding(id, frame, projection, item));
      continue;
    }
    if (!item?.coordinates) continue;
    const anchor = projectPoint(projection, item.coordinates);
    if (item.kind === 'gantry-crane') {
      meshes.push(...buildGantryCrane(id, anchor, item));
    } else if (item.kind === 'portal-crane') {
      meshes.push(...buildPortalCrane(id, anchor, item));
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
