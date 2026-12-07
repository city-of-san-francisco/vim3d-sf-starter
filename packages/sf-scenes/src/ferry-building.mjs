import { extent } from './geometry.mjs';
import { footprintWalls, surfaceMesh } from './meshes.mjs';
import { ferryBuildingTowerParts } from './ferry-building-tower.mjs';

const sandstone = '#d8d1c2';
const plinthStone = '#b6afa1';
const trimStone = '#e4dfd2';
const roofMetal = '#5c656b';
const skylightGlass = '#6d8799';
const arcadeGlass = '#3d454c';
const arcadeWarm = '#d4a65a';
const signBronze = '#2e2c29';
const stoneMaterial = 'stone-facade';

const naveHeightM = 15.2;
const pavilionRoofM = 16.2;
const pavilionParapetM = 16.8;
const ridgeHeightM = 19.6;

export function ferryBuildingFrame(outer) {
  let best;
  for (const [i, point] of outer.entries()) {
    const [x, z] = outer[(i + 1) % outer.length].map((value, j) => value - point[j]);
    const edgeLength = Math.hypot(x, z);
    if (!edgeLength) continue;
    const u = [x / edgeLength, z / edgeLength];
    const v = [-u[1], u[0]];
    const project = ([px, pz]) => [px * u[0] + pz * u[1], px * v[0] + pz * v[1]];
    const [left, bottom, right, top] = extent(outer.map(project));
    const area = (right - left) * (top - bottom);
    if (!best || area < best.area) best = { u, v, area, length: right - left, width: top - bottom };
  }
  let { u, v, length, width } = best;
  if (length < width) [u, v, length, width] = [v, u.map(value => -value), width, length];
  const projected = outer.map(([x, z]) => [x * u[0] + z * u[1], x * v[0] + z * v[1]]);
  const [minU, minV, maxU, maxV] = extent(projected);
  // Orient +v toward the projecting central pavilion (Embarcadero side, narrower u-span at extreme v).
  const spanAt = targetV => {
    const near = projected.filter(([, pv]) => Math.abs(pv - targetV) < 2).map(([pu]) => pu);
    return near.length ? Math.max(...near) - Math.min(...near) : Infinity;
  };
  if (spanAt(minV) < spanAt(maxV)) v = v.map(value => -value);
  // Keep right-handed frame in scene (x, z) so +u points SSE along the Embarcadero.
  if (u[0] * v[1] - u[1] * v[0] < 0) u = u.map(value => -value);
  const aligned = outer.map(([x, z]) => [x * u[0] + z * u[1], x * v[0] + z * v[1]]);
  const [left, bottom, right, top] = extent(aligned);
  const along = (left + right) / 2;
  const across = (bottom + top) / 2;
  const scene = (pu, pv) => [
    (pu + along) * u[0] + (pv + across) * v[0],
    (pu + along) * u[1] + (pv + across) * v[1],
  ];
  const local = ([x, z]) => [x * u[0] + z * u[1] - along, x * v[0] + z * v[1] - across];
  const halfLength = length / 2;
  const halfWidth = width / 2;
  const bayV = -halfWidth;
  const pavilionFrontV = halfWidth;
  const naveFrontV = pavilionFrontV - 9.0;
  const pavilionHalfU = 22.45;
  const towerAnchor = Object.freeze({
    u: 0,
    v: 20.5,
    roofM: pavilionRoofM,
    parapetM: pavilionParapetM,
    shaftWidthM: 12.8,
  });
  return {
    scene,
    local,
    uAxis: u,
    vAxis: v,
    length,
    width,
    halfLength,
    halfWidth,
    bayV,
    naveFrontV,
    pavilionFrontV,
    pavilionHalfU,
    towerAnchor,
  };
}

function rectangle(u, v, spanU, spanV) {
  return [
    [u - spanU / 2, v - spanV / 2],
    [u + spanU / 2, v - spanV / 2],
    [u + spanU / 2, v + spanV / 2],
    [u - spanU / 2, v + spanV / 2],
  ];
}

function merge(meshes) {
  const positions = [];
  const indices = [];
  for (const mesh of meshes) {
    const offset = positions.length / 3;
    for (const value of mesh.positions) positions.push(value);
    for (const index of mesh.indices ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)) {
      indices.push(offset + index);
    }
  }
  return { primitive: 'mesh', positions, indices };
}

function quadMesh(positions, indices, a, b, c, d) {
  const i = positions.length / 3;
  positions.push(...a, ...b, ...c, ...d);
  indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

// Build a 3D wall band along u at fixed v with real semicircular arched openings punched through it.
function archedWall(scene, y, {
  uStart, uEnd, vOuter, vInner, bottom, spring, rise, top, count, openingRatio, steps,
}) {
  const positions = [];
  const indices = [];
  const flip = vOuter < vInner;
  const pt = (u, level, v) => {
    const [sx, sz] = scene(u, v);
    return [sx, y(level), sz];
  };
  const emitQuad = (a, b, c, d) => (flip ? quadMesh(positions, indices, a, d, c, b) : quadMesh(positions, indices, a, b, c, d));
  const slice = (uA, uB, lowA, lowB, soffit) => {
    emitQuad(pt(uA, lowA, vOuter), pt(uB, lowB, vOuter), pt(uB, top, vOuter), pt(uA, top, vOuter));
    emitQuad(pt(uB, lowB, vInner), pt(uA, lowA, vInner), pt(uA, top, vInner), pt(uB, top, vInner));
    if (soffit) emitQuad(pt(uA, lowA, vOuter), pt(uA, lowA, vInner), pt(uB, lowB, vInner), pt(uB, lowB, vOuter));
  };
  const pitch = (uEnd - uStart) / count;
  const halfOpen = pitch * openingRatio / 2;
  for (let i = 0; i < count; i++) {
    const leftEdge = uStart + i * pitch;
    const rightEdge = leftEdge + pitch;
    const mid = (leftEdge + rightEdge) / 2;
    const left = mid - halfOpen;
    const right = mid + halfOpen;
    slice(leftEdge, left, bottom, bottom, false);
    slice(right, rightEdge, bottom, bottom, false);
    // Jamb reveals
    emitQuad(pt(left, bottom, vInner), pt(left, bottom, vOuter), pt(left, spring, vOuter), pt(left, spring, vInner));
    emitQuad(pt(right, bottom, vOuter), pt(right, bottom, vInner), pt(right, spring, vInner), pt(right, spring, vOuter));
    const arc = Array.from({ length: steps + 1 }, (_, j) => {
      const t = j * Math.PI / steps;
      return [mid - halfOpen * Math.cos(t), spring + rise * Math.sin(t)];
    });
    for (let j = 0; j < steps; j++) {
      const [uA, lowA] = arc[j];
      const [uB, lowB] = arc[j + 1];
      slice(uA, uB, lowA, lowB, true);
    }
  }
  return { primitive: 'mesh', positions, indices };
}

// Build a projecting stone archivolt trim ring around an arch opening.
function archivolt(scene, y, { mid, halfOpen, spring, rise, vFace, depth, trimWidth, steps }) {
  const positions = [];
  const indices = [];
  const vOut = vFace + depth;
  const pt = (u, level, v) => {
    const [sx, sz] = scene(u, v);
    return [sx, y(level), sz];
  };
  for (let j = 0; j < steps; j++) {
    const t0 = j * Math.PI / steps;
    const t1 = (j + 1) * Math.PI / steps;
    const u0i = mid - halfOpen * Math.cos(t0), y0i = spring + rise * Math.sin(t0);
    const u1i = mid - halfOpen * Math.cos(t1), y1i = spring + rise * Math.sin(t1);
    const u0o = mid - (halfOpen + trimWidth) * Math.cos(t0), y0o = spring + (rise + trimWidth) * Math.sin(t0);
    const u1o = mid - (halfOpen + trimWidth) * Math.cos(t1), y1o = spring + (rise + trimWidth) * Math.sin(t1);
    // Front face
    quadMesh(positions, indices, pt(u0i, y0i, vOut), pt(u1i, y1i, vOut), pt(u1o, y1o, vOut), pt(u0o, y0o, vOut));
    // Outer rim
    quadMesh(positions, indices, pt(u0o, y0o, vOut), pt(u1o, y1o, vOut), pt(u1o, y1o, vFace), pt(u0o, y0o, vFace));
    // Inner soffit
    quadMesh(positions, indices, pt(u1i, y1i, vOut), pt(u0i, y0i, vOut), pt(u0i, y0i, vFace), pt(u1i, y1i, vFace));
  }
  return { positions, indices };
}

// Build a pitched gable roof prism running along u from uStart to uEnd.
function gableRoof(scene, y, { uStart, uEnd, vSouth, vNorth, eave, ridge }) {
  const positions = [];
  const indices = [];
  const vMid = (vSouth + vNorth) / 2;
  const pt = (u, level, v) => {
    const [sx, sz] = scene(u, v);
    return [sx, y(level), sz];
  };
  // Two roof slopes
  quadMesh(positions, indices, pt(uStart, eave, vSouth), pt(uEnd, eave, vSouth), pt(uEnd, ridge, vMid), pt(uStart, ridge, vMid));
  quadMesh(positions, indices, pt(uEnd, eave, vNorth), pt(uStart, eave, vNorth), pt(uStart, ridge, vMid), pt(uEnd, ridge, vMid));
  // Two triangular gable ends
  for (const [u, rev] of [[uStart, false], [uEnd, true]]) {
    const base = positions.length / 3;
    positions.push(...pt(u, eave, vSouth), ...pt(u, eave, vNorth), ...pt(u, ridge, vMid));
    indices.push(...(rev ? [base, base + 1, base + 2] : [base, base + 2, base + 1]));
  }
  return { primitive: 'mesh', positions, indices };
}

export function ferryBuildingModel({ rings, base, height, heightScale, lod }) {
  const outer = rings[0];
  const frame = ferryBuildingFrame(outer);
  const {
    scene, halfLength, bayV, naveFrontV, pavilionFrontV, pavilionHalfU,
  } = frame;
  const y = metres => base + heightScale * metres;
  const center = scene(0, 0);
  const [eyeX, eyeZ] = scene(-halfLength * 0.52, pavilionFrontV + 148);
  const camera = {
    name: 'Ferry-Building',
    position: [eyeX, y(46), eyeZ],
    target: [center[0], y(18), center[1]],
  };

  const parts = [];
  const add = (suffix, geometry, color = sandstone, material, roofMaterial, emission) =>
    parts.push({ suffix, geometry, color, material, roofMaterial, ...(emission && { emission }) });
  const toScene = points => points.map(([u, v]) => scene(u, v));
  const block = (points, low, high) => {
    const ring = toScene(points);
    return merge([footprintWalls([ring], y(low), y(high) - y(low)), surfaceMesh([ring], y(high))]);
  };
  const rectBlock = (u, v, spanU, spanV, low, high) => block(rectangle(u, v, spanU, spanV), low, high);

  if (lod === 0) {
    const lod0Height = height || y(naveHeightM) - base;
    if (rings.length === 1) {
      add('footprint-base', { primitive: 'extrude', footprint: outer, base, height: lod0Height },
        sandstone, stoneMaterial, 'flat-roof');
    } else {
      add('footprint-base', footprintWalls(rings, base, lod0Height), sandstone, stoneMaterial);
      add('footprint-roof', surfaceMesh(rings, base + lod0Height), sandstone, 'flat-roof');
    }
    for (const part of ferryBuildingTowerParts({ frame, y, base, heightScale, lod })) parts.push(part);
    return { parts, camera };
  }

  // Ground rusticated plinth follows the exact DataSF surveyed footprint (including interior holes).
  const plinthHeight = y(1.6) - base;
  add('footprint-base', rings.length === 1
    ? { primitive: 'extrude', footprint: outer, base, height: plinthHeight }
    : merge([footprintWalls(rings, base, plinthHeight), surfaceMesh(rings, base + plinthHeight)]),
  plinthStone, stoneMaterial);

  const naveDepth = naveFrontV - bayV;
  const naveMidV = (naveFrontV + bayV) / 2;
  const naveSpanU = halfLength * 2 - 0.8;
  const pavDepth = pavilionFrontV - naveFrontV;
  const pavMidV = (pavilionFrontV + naveFrontV) / 2;
  const roofEaveVNorth = naveFrontV - 1.6;
  const roofEaveVSouth = bayV + 1.6;

  if (lod === 1) {
    add('nave-body', rectBlock(0, naveMidV, naveSpanU, naveDepth, 1.6, naveHeightM), sandstone, stoneMaterial);
    add('central-pavilion', rectBlock(0, pavMidV, pavilionHalfU * 2, pavDepth, 1.6, pavilionParapetM),
      sandstone, stoneMaterial);
    add('nave-roof', gableRoof(scene, y, {
      uStart: -halfLength + 1.2, uEnd: halfLength - 1.2,
      vSouth: roofEaveVSouth, vNorth: roofEaveVNorth, eave: naveHeightM, ridge: ridgeHeightM,
    }), roofMetal, 'flat-roof');
    add('nave-skylight', rectBlock(0, naveMidV, naveSpanU - 10, 8.6, ridgeHeightM - 0.4, ridgeHeightM + 1.5),
      skylightGlass);
    add('cornices', merge([
      rectBlock(0, naveMidV, naveSpanU + 1.0, naveDepth + 0.8, 14.5, 15.6),
      rectBlock(0, pavMidV, pavilionHalfU * 2 + 1.0, pavDepth + 0.8, 15.9, pavilionParapetM + 0.2),
    ]), trimStone);
    for (const part of ferryBuildingTowerParts({ frame, y, base, heightScale, lod })) parts.push(part);
    return { parts, camera };
  }

  const archSteps = lod === 3 ? 12 : 6;
  const wingStarts = [[-halfLength + 2.4, -pavilionHalfU - 0.6], [pavilionHalfU + 0.6, halfLength - 2.4]];
  const wingBays = 10;

  // Inner solid core behind the arcades so the building has deep shadowed galleries.
  const arcadeInset = 1.6;
  add('nave-core', rectBlock(0, naveMidV, naveSpanU - 3.2, naveDepth - 2 * arcadeInset - 0.5, 1.6, naveHeightM),
    sandstone, stoneMaterial);
  // Central pavilion recessed gallery core + flat roof deck under the clock tower.
  add('pavilion-core', rectBlock(0, pavMidV - 1.35, pavilionHalfU * 2 - 2.4, pavDepth - 2.7, 1.6, pavilionRoofM),
    sandstone, stoneMaterial);

  // Embarcadero-facing ground-floor and second-story arched facades on both wings.
  const facadeWalls = [];
  const glazing = [];
  const warmGlow = [];
  const pilasters = [];
  const archivolts = [];
  const balusters = [];

  for (const [uStart, uEnd] of wingStarts) {
    // Ground-floor arcade (10 bays per wing = 20 wing bays)
    facadeWalls.push(archedWall(scene, y, {
      uStart, uEnd, vOuter: naveFrontV, vInner: naveFrontV - arcadeInset,
      bottom: 1.6, spring: 5.4, rise: 1.9, top: 8.2,
      count: wingBays, openingRatio: 0.62, steps: archSteps,
    }));
    // Second-story arched clerestory windows
    facadeWalls.push(archedWall(scene, y, {
      uStart, uEnd, vOuter: naveFrontV, vInner: naveFrontV - 0.95,
      bottom: 8.2, spring: 11.4, rise: 1.35, top: 14.3,
      count: wingBays, openingRatio: 0.48, steps: archSteps,
    }));
    // Solid end-corner quoined piers outside each wing
    const endU = uStart < 0 ? -halfLength + 1.2 : halfLength - 1.2;
    facadeWalls.push(rectBlock(endU, naveMidV, 2.4, naveDepth, 1.6, naveHeightM));

    // Recessed glazing and warm interior marketplace backing per wing (positioned in front of nave-core)
    glazing.push(rectBlock((uStart + uEnd) / 2, naveFrontV - 1.05, uEnd - uStart - 1.2, 0.16, 8.6, 13.4));
    glazing.push(rectBlock((uStart + uEnd) / 2, naveFrontV - arcadeInset - 0.08, uEnd - uStart - 1.2, 0.16, 1.6, 7.6));
    if (lod === 3) {
      warmGlow.push(rectBlock((uStart + uEnd) / 2, naveFrontV - arcadeInset + 0.06, uEnd - uStart - 2.0, 0.1, 2.0, 6.4));
      const pitch = (uEnd - uStart) / wingBays;
      for (let i = 0; i <= wingBays; i++) {
        const pu = uStart + i * pitch;
        // Classical Tuscan/Doric pilasters between every bay
        pilasters.push(rectBlock(pu, naveFrontV + 0.18, 0.72, 0.42, 1.6, 14.2));
        pilasters.push(rectBlock(pu, naveFrontV + 0.24, 0.96, 0.54, 1.6, 2.2));
        pilasters.push(rectBlock(pu, naveFrontV + 0.24, 0.96, 0.54, 13.7, 14.25));
        // Parapet piers above each pilaster
        balusters.push(rectBlock(pu, naveFrontV - 0.15, 0.82, 0.65, 15.2, 16.05));
      }
      for (let i = 0; i < wingBays; i++) {
        const mid = uStart + (i + 0.5) * pitch;
        archivolts.push(archivolt(scene, y, {
          mid, halfOpen: pitch * 0.31, spring: 5.4, rise: 1.9,
          vFace: naveFrontV, depth: 0.22, trimWidth: 0.34, steps: archSteps,
        }));
      }
    }
  }

  // Central Pavilion: 3 monumental double-height entrance arches (matching the 3 DataSF front bays)
  // flanked by end piers with arched portals.
  const pavBayStart = -13.5;
  const pavBayEnd = 13.5;
  facadeWalls.push(archedWall(scene, y, {
    uStart: pavBayStart, uEnd: pavBayEnd, vOuter: pavilionFrontV, vInner: pavilionFrontV - 2.4,
    bottom: 1.6, spring: 9.8, rise: 3.1, top: 15.8,
    count: 3, openingRatio: 0.66, steps: archSteps,
  }));
  // Flanking central pavilion solid side bays (with arched openings)
  for (const [uStart, uEnd] of [[-pavilionHalfU, pavBayStart], [pavBayEnd, pavilionHalfU]]) {
    facadeWalls.push(archedWall(scene, y, {
      uStart, uEnd, vOuter: pavilionFrontV, vInner: pavilionFrontV - 1.8,
      bottom: 1.6, spring: 5.8, rise: 1.8, top: 8.6,
      count: 1, openingRatio: 0.52, steps: archSteps,
    }));
    facadeWalls.push(archedWall(scene, y, {
      uStart, uEnd, vOuter: pavilionFrontV, vInner: pavilionFrontV - 1.2,
      bottom: 8.6, spring: 12.0, rise: 1.4, top: 15.8,
      count: 1, openingRatio: 0.48, steps: archSteps,
    }));
  }
  // Pavilion side return walls (connecting pavilion to nave wings)
  for (const side of [-1, 1]) {
    facadeWalls.push(rectBlock(side * (pavilionHalfU - 0.6), pavMidV, 1.2, pavDepth, 1.6, 15.8));
  }
  // Deeply recessed central portico glazing and warm lobby glow (in front of pavilion-core)
  glazing.push(rectBlock(0, pavilionFrontV - 2.45, pavilionHalfU * 2 - 2.4, 0.16, 1.6, 14.5));
  if (lod === 3) {
    warmGlow.push(rectBlock(0, pavilionFrontV - 2.3, 25.5, 0.12, 1.8, 12.4));
    // Monumental paired columns framing the 3 grand central arches
    for (const pu of [-14.0, -4.5, 4.5, 14.0]) {
      for (const offset of [-0.55, 0.55]) {
        pilasters.push(rectBlock(pu + offset, pavilionFrontV + 0.35, 0.68, 0.72, 1.6, 15.6));
        pilasters.push(rectBlock(pu + offset, pavilionFrontV + 0.38, 0.92, 0.88, 1.6, 2.35));
        pilasters.push(rectBlock(pu + offset, pavilionFrontV + 0.38, 0.92, 0.88, 15.0, 15.65));
      }
    }
    // Archivolts for the 3 monumental entrance arches
    for (const mid of [-9.0, 0, 9.0]) {
      archivolts.push(archivolt(scene, y, {
        mid, halfOpen: 2.97, spring: 9.8, rise: 3.1,
        vFace: pavilionFrontV, depth: 0.32, trimWidth: 0.48, steps: archSteps,
      }));
    }
    // Pavilion parapet piers
    for (let i = 0; i <= 8; i++) {
      const pu = -pavilionHalfU + 0.5 + i * ((pavilionHalfU * 2 - 1.0) / 8);
      balusters.push(rectBlock(pu, pavilionFrontV - 0.25, 0.95, 0.75, 16.2, 17.15));
    }
  }

  // Bay-side (waterfront) 22-bay arcade facade so the Ferry Building is articulated from the Bay too
  facadeWalls.push(archedWall(scene, y, {
    uStart: -halfLength + 2.4, uEnd: halfLength - 2.4, vOuter: bayV, vInner: bayV + arcadeInset,
    bottom: 1.6, spring: 5.4, rise: 1.9, top: 8.4,
    count: 22, openingRatio: 0.6, steps: archSteps,
  }));
  facadeWalls.push(archedWall(scene, y, {
    uStart: -halfLength + 2.4, uEnd: halfLength - 2.4, vOuter: bayV, vInner: bayV + 0.95,
    bottom: 8.4, spring: 11.4, rise: 1.35, top: 14.3,
    count: 22, openingRatio: 0.46, steps: archSteps,
  }));
  glazing.push(rectBlock(0, bayV + arcadeInset + 0.08, naveSpanU - 4.8, 0.16, 1.6, 13.4));

  add('arcade-facades', merge(facadeWalls), sandstone, stoneMaterial);
  add('arcade-glazing', merge(glazing), arcadeGlass);
  if (warmGlow.length) add('arcade-warm-glow', merge(warmGlow), arcadeWarm);

  // Classical horizontal moldings: mid-level belt course, main overhanging cornice, and rooftop parapets.
  const cornices = [
    // Mid-level string course (wings + Bay side)
    rectBlock(0, naveMidV, naveSpanU + 0.6, naveDepth + 0.6, 7.9, 8.45),
    // Main nave entablature & projecting cornice
    rectBlock(0, naveMidV, naveSpanU + 1.2, naveDepth + 1.1, 14.25, 15.15),
    // Nave rooftop parapet walls (Embarcadero + Bay sides)
    rectBlock(0, naveFrontV - 0.25, naveSpanU, 0.55, 15.15, 15.85),
    rectBlock(0, bayV + 0.25, naveSpanU, 0.55, 15.15, 15.85),
    // Central pavilion belt course on flanking end bays only (keeps the 3 central grand arches open!)
    rectBlock((-pavilionHalfU + pavBayStart) / 2, pavMidV, pavBayStart + pavilionHalfU + 0.6, pavDepth + 0.7, 8.3, 8.85),
    rectBlock((pavilionHalfU + pavBayEnd) / 2, pavMidV, pavilionHalfU - pavBayEnd + 0.6, pavDepth + 0.7, 8.3, 8.85),
    // Central pavilion bold cornice and raised parapet
    rectBlock(0, pavMidV, pavilionHalfU * 2 + 1.4, pavDepth + 1.2, 15.65, 16.35),
    rectBlock(0, pavilionFrontV - 0.3, pavilionHalfU * 2, 0.65, 16.2, pavilionParapetM),
  ];
  add('entablature-and-cornices', merge(cornices), trimStone);

  // Gabled nave roof + raised central clerestory skylight monitor.
  add('nave-roof', gableRoof(scene, y, {
    uStart: -halfLength + 1.4, uEnd: halfLength - 1.4,
    vSouth: roofEaveVSouth, vNorth: roofEaveVNorth, eave: naveHeightM, ridge: ridgeHeightM,
  }), roofMetal, 'flat-roof');
  add('nave-skylight', gableRoof(scene, y, {
    uStart: -halfLength + 6, uEnd: halfLength - 6,
    vSouth: naveMidV - 4.4, vNorth: naveMidV + 4.4, eave: ridgeHeightM - 0.2, ridge: ridgeHeightM + 1.8,
  }), skylightGlass);

  if (lod === 3) {
    add('pilasters-and-columns', merge(pilasters), trimStone);
    add('archivolts', merge(archivolts), trimStone);
    add('balustrade-piers', merge(balusters), trimStone);

    // Pitched structural skylight ribs hugging the central nave clerestory slope
    const ribs = [];
    for (let u = -92; u <= 92; u += 8) {
      ribs.push(gableRoof(scene, y, {
        uStart: u - 0.14, uEnd: u + 0.14,
        vSouth: naveMidV - 4.45, vNorth: naveMidV + 4.45,
        eave: ridgeHeightM - 0.15, ridge: ridgeHeightM + 1.88,
      }));
    }
    add('skylight-ribs', merge(ribs), roofMetal);

    // Iconic "PORT OF SAN FRANCISCO" freestanding rooftop sign structure flanking the clock tower
    const signParts = [];
    for (const [uStart, uEnd] of [[-21.2, -7.8], [7.8, 21.2]]) {
      const span = uEnd - uStart;
      const mid = (uStart + uEnd) / 2;
      // Top and bottom sign rails
      signParts.push(rectBlock(mid, pavilionFrontV - 0.55, span, 0.22, 17.0, 17.22));
      signParts.push(rectBlock(mid, pavilionFrontV - 0.55, span, 0.22, 18.35, 18.58));
      // Vertical support posts & stylized letter blocks
      const letterCount = 9;
      const pitch = span / letterCount;
      for (let i = 0; i < letterCount; i++) {
        const lu = uStart + (i + 0.5) * pitch;
        signParts.push(rectBlock(lu, pavilionFrontV - 0.55, pitch * 0.62, 0.28, 17.22, 18.35));
      }
      for (const su of [uStart + 0.4, mid, uEnd - 0.4]) {
        signParts.push(rectBlock(su, pavilionFrontV - 0.85, 0.2, 0.65, 16.5, 18.4));
      }
    }
    add('port-sign-frame', merge(signParts), signBronze);
  }

  // Delegate clock tower & its night lighting to the dedicated tower module.
  for (const part of ferryBuildingTowerParts({ frame, y, base, heightScale, lod })) {
    parts.push(part);
  }

  return { parts, camera };
}
