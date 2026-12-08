import { surfaceMesh } from './meshes.mjs';
import { mergedGeometry } from './landmark-shapes.mjs';
import { buildLoftedTwilightWindows } from './twilight-windows.mjs';

const fullTurn = 2 * Math.PI;

function ringAreaXZ(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return area / 2;
}

function ensureCCW(ring) {
  // In Vim3D (+X east, +Y up, -Z north), a ring whose signed area in (x, z) is negative
  // winds counterclockwise when viewed from +Y (above), so side quads face outward.
  return ringAreaXZ(ring) > 0 ? [...ring].reverse() : ring;
}

function loftSections(sections, { capTop = true, capBottom = false, smooth = false } = {}) {
  const ordered = sections.map(({ y, ring }) => ({ y, ring: ensureCCW(ring) }));
  const n = ordered[0].ring.length;
  const positions = [];
  const indices = [];
  for (const { y, ring } of ordered) {
    for (const [x, z] of ring) positions.push(x, y, z);
  }
  for (let s = 0; s < ordered.length - 1; s++) {
    const rowA = s * n;
    const rowB = (s + 1) * n;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const a = rowA + i, b = rowA + next, c = rowB + next, d = rowB + i;
      indices.push(a, b, c, a, c, d);
    }
  }
  if (capTop) {
    const top = ordered[ordered.length - 1];
    const cx = top.ring.reduce((sum, [x]) => sum + x, 0) / n;
    const cz = top.ring.reduce((sum, [, z]) => sum + z, 0) / n;
    const centerIndex = positions.length / 3;
    positions.push(cx, top.y, cz);
    const row = (ordered.length - 1) * n;
    for (let i = 0; i < n; i++) indices.push(row + i, row + ((i + 1) % n), centerIndex);
  }
  if (capBottom) {
    const bot = ordered[0];
    const cx = bot.ring.reduce((sum, [x]) => sum + x, 0) / n;
    const cz = bot.ring.reduce((sum, [, z]) => sum + z, 0) / n;
    const centerIndex = positions.length / 3;
    positions.push(cx, bot.y, cz);
    for (let i = 0; i < n; i++) indices.push(centerIndex, (i + 1) % n, i);
  }
  return smooth ? { primitive: 'mesh', positions, indices, smooth: true } : { primitive: 'mesh', positions, indices };
}

function hollowRingLoft(outerBot, outerTop, innerBot, innerTop, lowY, highY) {
  const oB = ensureCCW(outerBot);
  const oT = ensureCCW(outerTop);
  const iB = ensureCCW(innerBot);
  const iT = ensureCCW(innerTop);
  const n = oB.length;
  const positions = [];
  const indices = [];
  const quad = (a, b, c, d) => {
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    // Outer wall
    quad([oB[i][0], lowY, oB[i][1]], [oB[next][0], lowY, oB[next][1]],
      [oT[next][0], highY, oT[next][1]], [oT[i][0], highY, oT[i][1]]);
    // Inner wall (reversed winding)
    quad([iB[next][0], lowY, iB[next][1]], [iB[i][0], lowY, iB[i][1]],
      [iT[i][0], highY, iT[i][1]], [iT[next][0], highY, iT[next][1]]);
    // Top rim
    quad([oT[i][0], highY, oT[i][1]], [oT[next][0], highY, oT[next][1]],
      [iT[next][0], highY, iT[next][1]], [iT[i][0], highY, iT[i][1]]);
    // Bottom rim
    quad([iB[i][0], lowY, iB[i][1]], [iB[next][0], lowY, iB[next][1]],
      [oB[next][0], lowY, oB[next][1]], [oB[i][0], lowY, oB[i][1]]);
  }
  return { primitive: 'mesh', positions, indices };
}

function rotatePoint(cx, cz, u, v, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [cx + u * cos - v * sin, cz + u * sin + v * cos];
}

function rectRing(cx, cz, width, depth, angle = 0) {
  const hw = width / 2, hd = depth / 2;
  return [[-hw, -hd], [-hw, hd], [hw, hd], [hw, -hd]].map(([u, v]) => rotatePoint(cx, cz, u, v, angle));
}

function chamferedRectRing(cx, cz, width, depth, chamfer, angle = 0) {
  const hw = width / 2, hd = depth / 2;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  return [
    [-hw + c, -hd], [-hw, -hd + c], [-hw, hd - c], [-hw + c, hd],
    [hw - c, hd], [hw, hd - c], [hw, -hd + c], [hw - c, -hd],
  ].map(([u, v]) => rotatePoint(cx, cz, u, v, angle));
}

function superellipseRing(cx, cz, rx, rz, exponent, segments = 32, angle = 0) {
  const p = 2 / exponent;
  return Array.from({ length: segments }, (_, i) => {
    const t = -fullTurn * i / segments;
    const ct = Math.cos(t), st = Math.sin(t);
    const u = Math.sign(ct) * Math.abs(ct) ** p * rx;
    const v = Math.sign(st) * Math.abs(st) ** p * rz;
    return rotatePoint(cx, cz, u, v, angle);
  });
}

function footprintCenter(footprint) {
  const xs = footprint.map(([x]) => x);
  const zs = footprint.map(([, z]) => z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

function extrudedBox(cx, cz, width, depth, lowY, highY, angle = 0) {
  return loftSections([
    { y: lowY, ring: rectRing(cx, cz, width, depth, angle) },
    { y: highY, ring: rectRing(cx, cz, width, depth, angle) },
  ], { capTop: true, capBottom: true });
}

function beamPrism(p0, p1, halfW, halfT) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  const tx = dx / len, ty = dy / len, tz = dz / len;
  // Pick a perpendicular axis
  const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let ux = ty * up[2] - tz * up[1], uy = tz * up[0] - tx * up[2], uz = tx * up[1] - ty * up[0];
  const uLen = Math.hypot(ux, uy, uz);
  ux /= uLen; uy /= uLen; uz /= uLen;
  const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
  const ringAt = ([x, y, z]) => [
    [x - ux * halfW - vx * halfT, y - uy * halfW - vy * halfT, z - uz * halfW - vz * halfT],
    [x + ux * halfW - vx * halfT, y + uy * halfW - vy * halfT, z + uz * halfW - vz * halfT],
    [x + ux * halfW + vx * halfT, y + uy * halfW + vy * halfT, z + uz * halfW + vz * halfT],
    [x - ux * halfW + vx * halfT, y - uy * halfW + vy * halfT, z - uz * halfW + vz * halfT],
  ];
  const a = ringAt(p0), b = ringAt(p1);
  const positions = [...a.flat(), ...b.flat()];
  const faces = [0, 3, 2, 1, 4, 5, 6, 7, 0, 1, 5, 4, 1, 2, 6, 5, 2, 3, 7, 6, 3, 0, 4, 7];
  const indices = [];
  for (let i = 0; i < faces.length; i += 4) {
    const [f0, f1, f2, f3] = faces.slice(i, i + 4);
    indices.push(f0, f1, f2, f0, f2, f3);
  }
  return { primitive: 'mesh', positions, indices };
}

// ============================================================================
// 1. Salesforce Tower (415 Mission St) — 326 m tapered curved obelisk + crown
// ============================================================================
export const salesforceTowerAnchor = [-122.396907, 37.789794];

export function salesforceTowerModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const totalM = 326;
  const podiumM = 18;
  const crownBaseM = 282;
  const crownRingBaseM = 319;
  const angle = -0.68; // Aligned with Mission / Fremont St SoMa grid (~-39 deg)
  const camera = { name: 'Salesforce-Tower', position: [cx + 260, y(170), cz + 260], target: [cx, y(160), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  // Tapered curved obelisk profile: gentle swell at lower third, graceful taper to crown
  const radiusAt = h => {
    const t = Math.max(0, Math.min(1, (h - podiumM) / (totalM - podiumM)));
    // Slight barrel swell around t=0.18, then smooth parabolic taper to crown
    const rx = 25.5 + 1.8 * Math.sin(Math.min(1, t * 2.2) * Math.PI) - 11.2 * t ** 1.75;
    const rz = rx * 0.96;
    return [rx, rz];
  };

  // Base podium
  add('podium', { primitive: 'extrude', footprint, base: y(0), height: podiumM * heightScale }, '#9aa3ad',
    { roughness: 0.55 });

  const segs = lod === 0 ? 12 : lod === 1 ? 20 : 32;
  const steps = lod === 0 ? 4 : lod === 1 ? 8 : 14;

  // Main curved tapered glass curtain-wall shaft
  const shaftSections = Array.from({ length: steps + 1 }, (_, i) => {
    const h = podiumM + (crownBaseM - podiumM) * (i / steps);
    const [rx, rz] = radiusAt(h);
    return { y: y(h), ring: superellipseRing(cx, cz, rx, rz, 3.1, segs, angle) };
  });
  add('shaft', loftSections(shaftSections, { capTop: true, smooth: lod >= 2 }), '#7b93a8',
    { roughness: 0.18, metalness: 0.45 });

  if (lod === 0) {
    const crownSections = [crownBaseM, 304, totalM].map(h => {
      const [rx, rz] = radiusAt(h);
      return { y: y(h), ring: superellipseRing(cx, cz, rx, rz, 3.1, segs, angle) };
    });
    add('crown', loftSections(crownSections, { capTop: true }), '#b8c6d2');
    return { parts, camera };
  }

  // Tapered glass crown screen (282m -> 319m) + inner softly-lit art core
  const crownSteps = lod >= 2 ? 6 : 3;
  const crownOuterSections = Array.from({ length: crownSteps + 1 }, (_, i) => {
    const h = crownBaseM + (crownRingBaseM - crownBaseM) * (i / crownSteps);
    const [rx, rz] = radiusAt(h);
    return { y: y(h), ring: superellipseRing(cx, cz, rx, rz, 3.1, segs, angle) };
  });
  add('crown-screen', loftSections(crownOuterSections, { capTop: false, smooth: lod >= 2 }), '#9db4c7',
    { roughness: 0.22, metalness: 0.5 });

  const coreSections = [crownBaseM + 2, 302, crownRingBaseM + 1].map(h => {
    const [rx, rz] = radiusAt(h);
    return { y: y(h), ring: superellipseRing(cx, cz, rx * 0.82, rz * 0.82, 3.1, segs, angle) };
  });
  add('crown-core', loftSections(coreSections, { capTop: true, smooth: lod >= 2 }), '#d9c5a8',
    { emission: { color: '#ffc87a', strength: 0.9 }, roughness: 0.4 });

  // Sculpted hollow crown ring parapet (319m -> 326m) + subtle twilight crown light ring
  const [rBotX, rBotZ] = radiusAt(crownRingBaseM);
  const [rTopX, rTopZ] = radiusAt(totalM);
  add('crown-ring', hollowRingLoft(
    superellipseRing(cx, cz, rBotX, rBotZ, 3.1, segs, angle),
    superellipseRing(cx, cz, rTopX, rTopZ, 3.1, segs, angle),
    superellipseRing(cx, cz, rBotX * 0.78, rBotZ * 0.78, 3.1, segs, angle),
    superellipseRing(cx, cz, rTopX * 0.78, rTopZ * 0.78, 3.1, segs, angle),
    y(crownRingBaseM), y(totalM),
  ), '#cbd5de', { roughness: 0.28, metalness: 0.55 });

  const [rGlowBotX, rGlowBotZ] = radiusAt(crownRingBaseM + 1.2);
  const [rGlowTopX, rGlowTopZ] = radiusAt(totalM - 0.8);
  add('crown-ring-glow', loftSections([
    { y: y(crownRingBaseM + 1.2), ring: superellipseRing(cx, cz, rGlowBotX + 0.36, rGlowBotZ + 0.36, 3.1, segs, angle) },
    { y: y(totalM - 0.8), ring: superellipseRing(cx, cz, rGlowTopX + 0.36, rGlowTopZ + 0.36, 3.1, segs, angle) },
  ], { capTop: false, capBottom: false, smooth: lod >= 2 }), '#ffcf86',
  { emission: { color: '#ffcf86', strength: 1.15 }, roughness: 0.25 });

  if (lod >= 2) {
    // Emissive scattered warm/cool office window bands along the curved tapered obelisk
    for (const part of buildLoftedTwilightWindows({
      id: 'salesforce-tower',
      ringAt: h => {
        const [rx, rz] = radiusAt(h);
        return superellipseRing(cx, cz, rx, rz, 3.1, segs, angle);
      },
      lowM: podiumM + 8,
      highM: crownBaseM - 4,
      y,
      floorStepM: 5.2,
      windowHeightM: 1.65,
      occupancy: 0.42,
      offset: 0.24,
      warmStrength: 1.55,
      coolStrength: 1.15,
    })) {
      add(part.suffix, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }

    // Horizontal aluminum spandrel bands wrapping the curved profile
    const bands = [];
    for (let h = 36; h <= 316; h += 20) {
      const [rx, rz] = radiusAt(h);
      const bandLo = superellipseRing(cx, cz, rx + 0.42, rz + 0.42, 3.1, segs, angle);
      const bandHi = superellipseRing(cx, cz, rx + 0.42, rz + 0.42, 3.1, segs, angle);
      bands.push(loftSections([{ y: y(h - 0.55), ring: bandLo }, { y: y(h + 0.55), ring: bandHi }],
        { capTop: false, capBottom: false }));
    }
    add('spandrel-bands', mergedGeometry(bands), '#bfc9d3', { roughness: 0.3, metalness: 0.55 });

    // Vertical tapering silver curtain-wall fins following the curved obelisk
    const finCount = lod === 3 ? 24 : 16;
    const finStations = [podiumM, 70, 125, 180, 235, crownBaseM, 304, totalM];
    const fins = [];
    for (let f = 0; f < finCount; f++) {
      const t = -fullTurn * f / finCount;
      const ct = Math.cos(t), st = Math.sin(t);
      const p = 2 / 3.1;
      const su = Math.sign(ct) * Math.abs(ct) ** p;
      const sv = Math.sign(st) * Math.abs(st) ** p;
      for (let s = 0; s < finStations.length - 1; s++) {
        const h0 = finStations[s], h1 = finStations[s + 1];
        const [rx0, rz0] = radiusAt(h0), [rx1, rz1] = radiusAt(h1);
        const [x0, z0] = rotatePoint(cx, cz, su * (rx0 + 0.45), sv * (rz0 + 0.45), angle);
        const [x1, z1] = rotatePoint(cx, cz, su * (rx1 + 0.45), sv * (rz1 + 0.45), angle);
        const seg = beamPrism([x0, y(h0), z0], [x1, y(h1), z1], 0.32, 0.45);
        if (seg) fins.push(seg);
      }
    }
    add('curtain-fins', mergedGeometry(fins), '#cfd8e0', { roughness: 0.26, metalness: 0.6 });
  }

  return { parts, camera };
}

// ============================================================================
// 2. Transamerica Pyramid (600 Montgomery St) — 260 m pyramid + E/W wings + spire
// ============================================================================
export const transamericaPyramidAnchor = [-122.402777, 37.795203];

export function transamericaPyramidModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const podiumM = 22;
  const shaftTopM = 196;
  const lanternTopM = 204;
  const spireTopM = 260;
  const baseWidthM = 45;
  const topWidthM = 11.4;
  const angle = 0.14; // Montgomery St FiDi grid alignment (~+8 deg)
  const camera = { name: 'Transamerica-Pyramid', position: [cx + 220, y(145), cz + 210], target: [cx, y(128), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  const widthAt = h => {
    const t = Math.max(0, Math.min(1, (h - podiumM) / (shaftTopM - podiumM)));
    return baseWidthM + (topWidthM - baseWidthM) * t;
  };

  // Base footprint slab + fluted structural truss base (0 -> 22m)
  add('base-plinth', { primitive: 'extrude', footprint, base: y(0), height: 6 * heightScale }, '#cfc9bc',
    { roughness: 0.72 });
  add('truss-core', loftSections([
    { y: y(6), ring: rectRing(cx, cz, baseWidthM * 0.84, baseWidthM * 0.84, angle) },
    { y: y(podiumM), ring: rectRing(cx, cz, baseWidthM, baseWidthM, angle) },
  ], { capTop: true }), '#bfb9ac', { roughness: 0.68 });

  if (lod >= 1) {
    // Diagonal perimeter concrete truss struts around the base (iconic inverted-V piers)
    const struts = [];
    const halfBot = baseWidthM * 0.52;
    const halfTop = baseWidthM * 0.50;
    const baysPerSide = 4;
    for (let side = 0; side < 4; side++) {
      const a = angle + side * (Math.PI / 2);
      for (let b = 0; b < baysPerSide; b++) {
        const u0 = -halfTop + (b / baysPerSide) * (2 * halfTop);
        const u1 = -halfTop + ((b + 1) / baysPerSide) * (2 * halfTop);
        const uMid = (u0 + u1) / 2;
        const [bx, bz] = rotatePoint(cx, cz, uMid, halfBot, a);
        const [tx0, tz0] = rotatePoint(cx, cz, u0, halfTop, a);
        const [tx1, tz1] = rotatePoint(cx, cz, u1, halfTop, a);
        const s1 = beamPrism([bx, y(4), bz], [tx0, y(podiumM), tz0], 0.9, 1.1);
        const s2 = beamPrism([bx, y(4), bz], [tx1, y(podiumM), tz1], 0.9, 1.1);
        if (s1) struts.push(s1);
        if (s2) struts.push(s2);
      }
    }
    add('base-truss', mergedGeometry(struts), '#dfd9cd', { roughness: 0.65 });
  }

  // Main 4-sided tapered quartz-aggregate pyramid shaft (22m -> 196m)
  add('shaft', loftSections([
    { y: y(podiumM), ring: rectRing(cx, cz, baseWidthM, baseWidthM, angle) },
    { y: y(shaftTopM), ring: rectRing(cx, cz, topWidthM, topWidthM, angle) },
  ], { capTop: true }), '#e3dfd4', { roughness: 0.62 });

  // Iconic East & West vertical elevator/stairwell wings protruding out of the sloping sides!
  // They rise vertically from ~96m to ~180m on the +/-X (east/west) faces.
  const wingBotM = 96;
  const wingTopM = 178;
  const wingDepthM = 13.5; // N-S width of each wing
  const wingOuterX = widthAt(wingBotM) / 2 + 4.2; // Protrudes cleanly past the sloping shaft as it rises
  const wingInnerX = widthAt(wingTopM) / 2 - 1.5;
  const wingSpanX = wingOuterX - wingInnerX;
  const wingCenterOffset = (wingOuterX + wingInnerX) / 2;
  const wings = [];
  for (const side of [-1, 1]) {
    const [wx, wz] = rotatePoint(cx, cz, side * wingCenterOffset, 0, angle);
    wings.push(extrudedBox(wx, wz, wingSpanX, wingDepthM, y(wingBotM), y(wingTopM), angle));
    // Crown cap overhang on each wing
    wings.push(extrudedBox(wx, wz, wingSpanX + 0.8, wingDepthM + 0.8, y(wingTopM - 1.5), y(wingTopM + 0.6), angle));
  }
  add('elevator-wings', mergedGeometry(wings), '#dcd7cb', { roughness: 0.6 });

  if (lod >= 2) {
    // Horizontal recessed window bands wrapping all 4 sloping pyramid faces
    const windowBands = [];
    for (let h = 30; h <= 186; h += 8) {
      const w0 = widthAt(h) + 0.35;
      const w1 = widthAt(h + 2.6) + 0.35;
      windowBands.push(loftSections([
        { y: y(h), ring: rectRing(cx, cz, w0, w0, angle) },
        { y: y(h + 2.6), ring: rectRing(cx, cz, w1, w1, angle) },
      ], { capTop: false, capBottom: false }));
    }
    add('window-bands', mergedGeometry(windowBands), '#465462', { roughness: 0.22, metalness: 0.35 });

    // Emissive scattered warm/cool office window clusters nestled inside the recessed window bands
    for (const part of buildLoftedTwilightWindows({
      id: 'transamerica-pyramid',
      ringAt: h => {
        const w = widthAt(h);
        return rectRing(cx, cz, w, w, angle);
      },
      lowM: 30,
      highM: 186,
      y,
      floorStepM: 8,
      windowHeightM: 2.1,
      occupancy: 0.44,
      offset: 0.34,
      warmStrength: 1.55,
      coolStrength: 1.15,
    })) {
      add(part.suffix, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }

    // Corner concrete ribs accentuating the four edges of the pyramid
    const cornerRibs = [];
    const botCorner = baseWidthM / 2 + 0.4;
    const topCorner = topWidthM / 2 + 0.3;
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      const [bx, bz] = rotatePoint(cx, cz, sx * botCorner, sz * botCorner, angle);
      const [tx, tz] = rotatePoint(cx, cz, sx * topCorner, sz * topCorner, angle);
      const rib = beamPrism([bx, y(podiumM), bz], [tx, y(shaftTopM), tz], 0.65, 0.65);
      if (rib) cornerRibs.push(rib);
    }
    add('corner-ribs', mergedGeometry(cornerRibs), '#ebe7dc', { roughness: 0.58 });
  }

  // Crown lantern band (196m -> 204m)
  add('crown-lantern', loftSections([
    { y: y(shaftTopM), ring: rectRing(cx, cz, topWidthM, topWidthM, angle) },
    { y: y(lanternTopM), ring: rectRing(cx, cz, topWidthM * 0.84, topWidthM * 0.84, angle) },
  ], { capTop: true }), '#d8e0e6', { emission: { color: '#ffe6c4', strength: 0.35 }, roughness: 0.28, metalness: 0.55 });

  // Tall louvered aluminum spire (204m -> 260m)
  const spireWidthAt = h => {
    if (h <= 246) {
      const t = Math.max(0, Math.min(1, (h - lanternTopM) / (246 - lanternTopM)));
      return topWidthM * 0.82 + (2.2 - topWidthM * 0.82) * t;
    }
    const t = Math.max(0, Math.min(1, (h - 246) / (spireTopM - 246)));
    return 2.2 + (0.35 - 2.2) * t;
  };
  add('spire', loftSections([
    { y: y(lanternTopM), ring: rectRing(cx, cz, topWidthM * 0.82, topWidthM * 0.82, angle) },
    { y: y(246), ring: rectRing(cx, cz, 2.2, 2.2, angle) },
    { y: y(spireTopM), ring: rectRing(cx, cz, 0.35, 0.35, angle) },
  ], { capTop: true }), '#d4dce3', { roughness: 0.25, metalness: 0.65 });

  // Illuminated rainbow/prismatic crown lighting elements on the crown lantern and spire
  const prismSpectrum = [
    { name: 'crown-prism-rose', color: '#ff3b6f', strength: 1.85 },
    { name: 'crown-prism-amber', color: '#ff8c24', strength: 1.85 },
    { name: 'crown-prism-gold', color: '#ffd933', strength: 1.75 },
    { name: 'crown-prism-emerald', color: '#26e086', strength: 1.75 },
    { name: 'crown-prism-cyan', color: '#24c4ff', strength: 1.85 },
    { name: 'crown-prism-violet', color: '#8a5cff', strength: 2.0 },
  ];
  const prismBandCount = prismSpectrum.length;
  for (let i = 0; i < prismBandCount; i++) {
    const { name, color, strength } = prismSpectrum[i];
    const pieces = [];
    // Stacked prismatic light band wrapping the crown lantern (196.2m -> 203.8m)
    const l0 = shaftTopM + 0.2 + (i / prismBandCount) * (lanternTopM - shaftTopM - 0.4);
    const l1 = shaftTopM + 0.2 + ((i + 1) / prismBandCount) * (lanternTopM - shaftTopM - 0.4);
    const lw0 = topWidthM * (1 - 0.16 * ((l0 - shaftTopM) / (lanternTopM - shaftTopM))) + 0.36;
    const lw1 = topWidthM * (1 - 0.16 * ((l1 - shaftTopM) / (lanternTopM - shaftTopM))) + 0.36;
    pieces.push(loftSections([
      { y: y(l0), ring: rectRing(cx, cz, lw0, lw0, angle) },
      { y: y(l1), ring: rectRing(cx, cz, lw1, lw1, angle) },
    ], { capTop: false, capBottom: false }));

    // Ascending prismatic light collar + glowing corner ribs up the tapered spire (205m -> 250m)
    const s0 = 205 + (i / prismBandCount) * 44;
    const s1 = s0 + 44 / prismBandCount;
    const collarH = Math.min(2.6, (s1 - s0) * 0.42);
    const cw0 = spireWidthAt(s0 + 1.0) + 0.32;
    const cw1 = spireWidthAt(s0 + 1.0 + collarH) + 0.32;
    pieces.push(loftSections([
      { y: y(s0 + 1.0), ring: rectRing(cx, cz, cw0, cw0, angle) },
      { y: y(s0 + 1.0 + collarH), ring: rectRing(cx, cz, cw1, cw1, angle) },
    ], { capTop: false, capBottom: false }));

    const rBot = spireWidthAt(s0) / 2 + 0.22;
    const rTop = spireWidthAt(s1) / 2 + 0.22;
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      const [bx, bz] = rotatePoint(cx, cz, sx * rBot, sz * rBot, angle);
      const [tx, tz] = rotatePoint(cx, cz, sx * rTop, sz * rTop, angle);
      const rib = beamPrism([bx, y(s0), bz], [tx, y(s1), tz], 0.26, 0.26);
      if (rib) pieces.push(rib);
    }
    add(name, mergedGeometry(pieces), color, { emission: { color, strength }, roughness: 0.2 });
  }

  return { parts, camera };
}

// ============================================================================
// 3. 181 Fremont St — 245 m stepped/chamfered diagrid tower + offset spire
// ============================================================================
export const oneEightyOneFremontAnchor = [-122.395345, 37.789809];

export function oneEightyOneFremontModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const angle = -0.68;
  const camera = { name: '181-Fremont', position: [cx + 210, y(140), cz + 210], target: [cx, y(120), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  // Podium
  add('podium', { primitive: 'extrude', footprint, base: y(0), height: 16 * heightScale }, '#7e8994',
    { roughness: 0.45 });

  // Main chamfered lower/mid glass shaft (16m -> 158m)
  const w1 = 34, d1 = 30, ch1 = 4.5;
  add('shaft-lower', loftSections([
    { y: y(16), ring: chamferedRectRing(cx, cz, w1, d1, ch1, angle) },
    { y: y(158), ring: chamferedRectRing(cx, cz, w1, d1, ch1, angle) },
  ], { capTop: true }), '#667f94', { roughness: 0.2, metalness: 0.45 });

  // Stepped chamfered upper residential tier (158m -> 200m)
  const w2 = 28.5, d2 = 25.5, ch2 = 4.0;
  add('shaft-upper', loftSections([
    { y: y(158), ring: chamferedRectRing(cx, cz, w2, d2, ch2, angle) },
    { y: y(200), ring: chamferedRectRing(cx, cz, w2, d2, ch2, angle) },
  ], { capTop: true }), '#7691a8', { roughness: 0.18, metalness: 0.48 });

  // Sloped/stepped sawtooth crown (200m -> 214m)
  add('crown', loftSections([
    { y: y(200), ring: chamferedRectRing(cx, cz, w2 * 0.88, d2 * 0.88, 3.2, angle) },
    { y: y(214), ring: chamferedRectRing(cx, cz, w2 * 0.62, d2 * 0.62, 2.4, angle) },
  ], { capTop: true }), '#9fb2c2', { roughness: 0.25, metalness: 0.55 });

  // Iconic slender tapered rooftop spire (214m -> 245m)
  add('spire', loftSections([
    { y: y(212), ring: rectRing(cx, cz, 2.4, 2.4, angle) },
    { y: y(245), ring: rectRing(cx, cz, 0.3, 0.3, angle) },
  ], { capTop: true }), '#cfd8e0', { roughness: 0.25, metalness: 0.65 });

  if (lod >= 2) {
    // External structural diagrid exoskeleton + mechanical belt truss
    const braces = [];
    const tiers = [16, 52, 88, 124, 158];
    const hw = w1 / 2 + 0.5, hd = d1 / 2 + 0.5;
    for (let t = 0; t < tiers.length - 1; t++) {
      const y0 = y(tiers[t]), y1 = y(tiers[t + 1]);
      // X-braces on all 4 faces
      const faces = [
        [[-hw + ch1, -hd], [hw - ch1, -hd]],
        [[-hw + ch1, hd], [hw - ch1, hd]],
        [[-hw, -hd + ch1], [-hw, hd - ch1]],
        [[hw, -hd + ch1], [hw, hd - ch1]],
      ];
      for (const [pA, pB] of faces) {
        const [ax, az] = rotatePoint(cx, cz, pA[0], pA[1], angle);
        const [bx, bz] = rotatePoint(cx, cz, pB[0], pB[1], angle);
        const dA = beamPrism([ax, y0, az], [bx, y1, bz], 0.55, 0.6);
        const dB = beamPrism([bx, y0, bz], [ax, y1, az], 0.55, 0.6);
        if (dA) braces.push(dA);
        if (dB) braces.push(dB);
      }
    }
    // Mechanical belt band at 156m-160m
    braces.push(loftSections([
      { y: y(156), ring: chamferedRectRing(cx, cz, w1 + 1.0, d1 + 1.0, ch1, angle) },
      { y: y(160), ring: chamferedRectRing(cx, cz, w1 + 1.0, d1 + 1.0, ch1, angle) },
    ], { capTop: true, capBottom: true }));
    add('diagrid', mergedGeometry(braces), '#c2cbd4', { roughness: 0.3, metalness: 0.6 });

    // Emissive scattered warm/cool office & residential window strips on 181 Fremont
    for (const part of buildLoftedTwilightWindows({
      id: '181-fremont-lower',
      ringAt: () => chamferedRectRing(cx, cz, w1, d1, ch1, angle),
      lowM: 22,
      highM: 152,
      y,
      floorStepM: 4.8,
      windowHeightM: 1.55,
      occupancy: 0.42,
      offset: 0.22,
      warmStrength: 1.5,
      coolStrength: 1.15,
    })) {
      add(`lower-${part.suffix}`, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }
    for (const part of buildLoftedTwilightWindows({
      id: '181-fremont-upper',
      ringAt: () => chamferedRectRing(cx, cz, w2, d2, ch2, angle),
      lowM: 162,
      highM: 196,
      y,
      floorStepM: 4.6,
      windowHeightM: 1.5,
      occupancy: 0.38,
      offset: 0.22,
      warmStrength: 1.5,
      coolStrength: 1.15,
    })) {
      add(`upper-${part.suffix}`, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }
  }

  return { parts, camera };
}

// ============================================================================
// 4. 555 California St (Bank of America Center) — 237 m stepped carnelian granite
// ============================================================================
export const fiveFiftyFiveCaliforniaAnchor = [-122.403758, 37.792108];

export function fiveFiftyFiveCaliforniaModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const angle = 0.14; // California St FiDi grid
  const camera = { name: '555-California', position: [cx + 220, y(140), cz + 200], target: [cx, y(118), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  const granite = '#5e4341';
  const darkGranite = '#4c3635';
  const bronzeGlass = '#3d464f';

  // Podium
  add('podium', { primitive: 'extrude', footprint, base: y(0), height: 14 * heightScale }, darkGranite,
    { roughness: 0.52 });

  // Stepped wedding-cake massing: main broad slab + 3 dramatic upper setbacks
  const tiers = [
    { suffix: 'tier-1', low: 14, high: 168, w: 62, d: 38, ch: 2.0 },
    { suffix: 'tier-2', low: 168, high: 196, w: 50, d: 34, ch: 2.0 },
    { suffix: 'tier-3', low: 196, high: 220, w: 38, d: 28, ch: 1.8 },
    { suffix: 'crown', low: 220, high: 237, w: 26, d: 22, ch: 1.5 },
  ];
  for (const { suffix, low, high, w, d, ch } of tiers) {
    add(suffix, loftSections([
      { y: y(low), ring: chamferedRectRing(cx, cz, w, d, ch, angle) },
      { y: y(high), ring: chamferedRectRing(cx, cz, w, d, ch, angle) },
    ], { capTop: true }), suffix === 'crown' ? darkGranite : granite, { roughness: 0.45, metalness: 0.15 });
  }

  if (lod >= 2) {
    // Signature vertical sawtooth bay-window ribs running up the broad N/S and E/W faces
    const ribs = [];
    const ribCountX = lod === 3 ? 11 : 7;
    const ribCountZ = lod === 3 ? 7 : 5;
    for (const [tierH, w, d] of [[168, 62, 38], [196, 50, 34]]) {
      const low = tierH === 168 ? 14 : 168;
      for (let i = 0; i < ribCountX; i++) {
        const u = -w * 0.42 + (i / (ribCountX - 1)) * (w * 0.84);
        for (const side of [-1, 1]) {
          const [rx, rz] = rotatePoint(cx, cz, u, side * (d / 2 + 0.7), angle);
          ribs.push(extrudedBox(rx, rz, 2.2, 1.5, y(low), y(tierH), angle));
        }
      }
      for (let i = 0; i < ribCountZ; i++) {
        const v = -d * 0.38 + (i / (ribCountZ - 1)) * (d * 0.76);
        for (const side of [-1, 1]) {
          const [rx, rz] = rotatePoint(cx, cz, side * (w / 2 + 0.7), v, angle);
          ribs.push(extrudedBox(rx, rz, 1.5, 2.2, y(low), y(tierH), angle));
        }
      }
    }
    add('bay-ribs', mergedGeometry(ribs), '#6d4f4c', { roughness: 0.42, metalness: 0.18 });

    // Horizontal bronze-glass spandrel strips at setback levels
    const bands = [];
    for (let h = 28; h <= 162; h += 16) {
      bands.push(loftSections([
        { y: y(h), ring: chamferedRectRing(cx, cz, 62.5, 38.5, 2.0, angle) },
        { y: y(h + 2.2), ring: chamferedRectRing(cx, cz, 62.5, 38.5, 2.0, angle) },
      ], { capTop: false, capBottom: false }));
    }
    add('window-bands', mergedGeometry(bands), bronzeGlass, { roughness: 0.22, metalness: 0.35 });

    // Emissive scattered warm/cool office windows on 555 California tiers
    for (const [tierId, low, high, w, d, ch] of [
      ['t1', 22, 164, 62, 38, 2.0],
      ['t2', 170, 194, 50, 34, 2.0],
      ['t3', 198, 218, 38, 28, 1.8],
    ]) {
      for (const part of buildLoftedTwilightWindows({
        id: `555-california-${tierId}`,
        ringAt: () => chamferedRectRing(cx, cz, w, d, ch, angle),
        lowM: low,
        highM: high,
        y,
        floorStepM: 5.0,
        windowHeightM: 1.55,
        occupancy: 0.4,
        offset: 0.35,
        warmStrength: 1.5,
        coolStrength: 1.15,
      })) {
        add(`${tierId}-${part.suffix}`, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
      }
    }
  }

  return { parts, camera };
}

// ============================================================================
// 5. 345 California Center — 212 m shaft + twin 45-degree rotated spires
// ============================================================================
export const threeFortyFiveCaliforniaAnchor = [-122.400450, 37.792595];

export function threeFortyFiveCaliforniaModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const angle = 0.14;
  const camera = { name: '345-California', position: [cx + 210, y(130), cz + 200], target: [cx, y(108), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  const stone = '#b4a191';
  const glass = '#637a8e';

  // Podium + main slab shaft (0 -> 162m)
  add('podium', { primitive: 'extrude', footprint, base: y(0), height: 14 * heightScale }, '#9e8c7d',
    { roughness: 0.62 });
  add('shaft', loftSections([
    { y: y(14), ring: chamferedRectRing(cx, cz, 68, 34, 3.0, angle) },
    { y: y(162), ring: chamferedRectRing(cx, cz, 64, 32, 3.0, angle) },
  ], { capTop: true }), stone, { roughness: 0.56 });

  // Twin 45-degree-rotated upper towers (162m -> 196m) + glass pyramidal spires (196m -> 212m)
  const twinOffsets = [-18.5, 18.5];
  const twinShafts = [];
  const twinRoofs = [];
  const twinFinials = [];
  for (const offset of twinOffsets) {
    const [tx, tz] = rotatePoint(cx, cz, offset, 0, angle);
    const rot = angle + Math.PI / 4;
    twinShafts.push(loftSections([
      { y: y(160), ring: rectRing(tx, tz, 20, 20, rot) },
      { y: y(196), ring: rectRing(tx, tz, 19.2, 19.2, rot) },
    ], { capTop: true }));
    twinRoofs.push(loftSections([
      { y: y(196), ring: rectRing(tx, tz, 19.2, 19.2, rot) },
      { y: y(211), ring: rectRing(tx, tz, 1.2, 1.2, rot) },
    ], { capTop: true }));
    twinFinials.push(loftSections([
      { y: y(210), ring: rectRing(tx, tz, 0.7, 0.7, rot) },
      { y: y(219), ring: rectRing(tx, tz, 0.2, 0.2, rot) },
    ], { capTop: true }));
  }
  add('twin-towers', mergedGeometry(twinShafts), stone, { roughness: 0.54 });
  add('twin-spires', mergedGeometry(twinRoofs), glass, { roughness: 0.18, metalness: 0.5 });
  add('twin-finials', mergedGeometry(twinFinials), '#ced7df', { roughness: 0.25, metalness: 0.65 });

  if (lod >= 1) {
    // Glass skybridge connecting the twin towers
    add('skybridge', extrudedBox(cx, cz, 18, 9, y(166), y(177), angle), glass,
      { emission: { color: '#ffc87a', strength: 0.95 }, roughness: 0.2, metalness: 0.45 });
  }

  if (lod >= 2) {
    for (const part of buildLoftedTwilightWindows({
      id: '345-california-shaft',
      ringAt: h => {
        const t = Math.max(0, Math.min(1, (h - 14) / (162 - 14)));
        return chamferedRectRing(cx, cz, 68 - 4 * t, 34 - 2 * t, 3.0, angle);
      },
      lowM: 22,
      highM: 158,
      y,
      floorStepM: 5.0,
      windowHeightM: 1.55,
      occupancy: 0.4,
      offset: 0.26,
      warmStrength: 1.5,
      coolStrength: 1.15,
    })) {
      add(part.suffix, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }
  }

  return { parts, camera };
}

// ============================================================================
// 6. One Rincon Hill South Tower — 195 m chamfered glass tower + wind-screen crown
// ============================================================================
export const oneRinconHillAnchor = [-122.392052, 37.786402];

export function oneRinconHillModel({ rings: [footprint], base, heightScale, lod }) {
  const { cx, cz } = footprintCenter(footprint);
  const y = m => base + heightScale * m;
  const angle = -0.68;
  const camera = { name: 'One-Rincon-Hill', position: [cx + 200, y(120), cz + 190], target: [cx, y(98), cz] };
  const parts = [];
  const add = (suffix, geometry, color, extra = {}) => parts.push({ suffix, geometry, color, ...extra });

  // Podium
  add('podium', { primitive: 'extrude', footprint, base: y(0), height: 18 * heightScale }, '#8a949d',
    { roughness: 0.55 });

  // Slender chamfered blue-green glass shaft (18m -> 178m)
  add('shaft', loftSections([
    { y: y(18), ring: chamferedRectRing(cx, cz, 32, 26, 4.0, angle) },
    { y: y(178), ring: chamferedRectRing(cx, cz, 31, 25, 4.0, angle) },
  ], { capTop: true }), '#6c8d9b', { roughness: 0.2, metalness: 0.42 });

  // Open rooftop wind-screen crown (178m -> 195m)
  add('wind-crown', hollowRingLoft(
    chamferedRectRing(cx, cz, 31.2, 25.2, 4.0, angle),
    chamferedRectRing(cx, cz, 30.0, 24.0, 4.0, angle),
    chamferedRectRing(cx, cz, 28.4, 22.4, 3.6, angle),
    chamferedRectRing(cx, cz, 27.4, 21.4, 3.6, angle),
    y(178), y(195),
  ), '#b5c6d1', { roughness: 0.25, metalness: 0.52 });

  if (lod >= 2) {
    // Horizontal slab edge bands along the residential tower
    const slabs = [];
    for (let h = 32; h <= 172; h += 14) {
      slabs.push(loftSections([
        { y: y(h), ring: chamferedRectRing(cx, cz, 32.1, 26.1, 4.0, angle) },
        { y: y(h + 0.9), ring: chamferedRectRing(cx, cz, 32.1, 26.1, 4.0, angle) },
      ], { capTop: false, capBottom: false }));
    }
    add('slab-bands', mergedGeometry(slabs), '#b9c6cf', { roughness: 0.35, metalness: 0.4 });

    for (const part of buildLoftedTwilightWindows({
      id: 'one-rincon-hill',
      ringAt: h => {
        const t = Math.max(0, Math.min(1, (h - 18) / (178 - 18)));
        return chamferedRectRing(cx, cz, 32 - t, 26 - t, 4.0, angle);
      },
      lowM: 26,
      highM: 172,
      y,
      floorStepM: 4.8,
      windowHeightM: 1.5,
      occupancy: 0.38,
      offset: 0.24,
      warmStrength: 1.5,
      coolStrength: 1.1,
    })) {
      add(part.suffix, part.geometry, part.color, { emission: part.emission, roughness: part.roughness });
    }
  }

  return { parts, camera };
}
