import { footprintWalls, ringArea, surfaceMesh } from '../meshes.mjs';

/**
 * Footprint-accurate Navy buildings for the Hunters Point Shipyard scenes.
 *
 * Each item carries an authored, simplified WGS84 footprint (derived from the DataSF Building
 * Footprints dataset, PDDL), a wall height, an optional roof form and optional horizontal wall
 * bands (window ribbons, clerestories) that use their own material. Geometry is emitted in
 * absolute scene X/Z around the footprint centroid, with Y measured from the ground sampled at
 * that centroid; walls continue `plinthM` below grade so sloping sites never show a gap.
 */

function sceneRing(projection, footprint) {
  const ring = footprint.map(point => projection.scene(projection.eastNorth(point)));
  const [first, last] = [ring[0], ring.at(-1)];
  if (ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop();
  return ring;
}

function centroid(ring) {
  const [sx, sz] = ring.reduce(([x, z], [px, pz]) => [x + px, z + pz], [0, 0]);
  return [sx / ring.length, sz / ring.length];
}

/** Minimum-area oriented bounding box of a ring: { center, axis (unit), cross (unit), length, width }. */
export function orientedBox(ring) {
  let best;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const u = [(bx - ax) / len, (bz - az) / len];
    const v = [-u[1], u[0]];
    const us = ring.map(([x, z]) => x * u[0] + z * u[1]);
    const vs = ring.map(([x, z]) => x * v[0] + z * v[1]);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      best = { area, u, v, length: u1 - u0, width: v1 - v0,
        center: [cu * u[0] + cv * v[0], cu * u[1] + cv * v[1]] };
    }
  }
  // Long axis first.
  if (best.width > best.length) {
    return { center: best.center, axis: best.v, cross: best.u.map(c => -c), length: best.width, width: best.length };
  }
  return { center: best.center, axis: best.u, cross: best.v, length: best.length, width: best.width };
}

function boxFrame(box) {
  const { center: [cx, cz], axis: [ax, az], cross: [vx, vz] } = box;
  return (a, y, c) => [cx + a * ax + c * vx, y, cz + a * az + c * vz];
}

function pushTri(positions, a, b, c) {
  positions.push(...a, ...b, ...c);
}

function pushQuad(positions, a, b, c, d) {
  pushTri(positions, a, b, c);
  pushTri(positions, a, c, d);
}

function addBox(positions, at, a0, y0, c0, a1, y1, c1) {
  const p = (a, y, c) => at(a, y, c);
  const [p000, p100, p110, p010] = [p(a0, y0, c0), p(a1, y0, c0), p(a1, y1, c0), p(a0, y1, c0)];
  const [p001, p101, p111, p011] = [p(a0, y0, c1), p(a1, y0, c1), p(a1, y1, c1), p(a0, y1, c1)];
  pushQuad(positions, p010, p011, p111, p110);
  pushQuad(positions, p000, p100, p101, p001);
  pushQuad(positions, p001, p101, p111, p011);
  pushQuad(positions, p100, p000, p010, p110);
  pushQuad(positions, p101, p100, p110, p111);
  pushQuad(positions, p000, p001, p011, p010);
}

/** Gable roof over the oriented box: ridge along the long axis, closed gable ends. */
function gableRoof(box, eaveM, ridgeM, overhangM = 0.5) {
  const at = boxFrame(box);
  const hl = box.length / 2 + overhangM, hw = box.width / 2 + overhangM;
  const roof = [], gables = [];
  const [l0, l1, r0, r1] = [at(-hl, eaveM, -hw), at(hl, eaveM, -hw), at(-hl, eaveM, hw), at(hl, eaveM, hw)];
  const [k0, k1] = [at(-hl, ridgeM, 0), at(hl, ridgeM, 0)];
  pushQuad(roof, l0, l1, k1, k0);
  pushQuad(roof, r1, r0, k0, k1);
  pushTri(gables, l0, k0, r0);
  pushTri(gables, r1, k1, l1);
  return { roof, gables };
}

/**
 * Sawtooth (north-light) roof over the oriented box: teeth repeat along the long axis, each a
 * sloped plane rising `toothM` over one pitch and dropping back down a vertical glazed face.
 */
function sawtoothRoof(box, eaveM, toothM, pitchM) {
  const at = boxFrame(box);
  const hl = box.length / 2, hw = box.width / 2;
  const count = Math.max(1, Math.round(box.length / pitchM));
  const step = box.length / count;
  const slopes = [], glazing = [], ends = [];
  for (let i = 0; i < count; i++) {
    const a0 = -hl + i * step, a1 = a0 + step;
    pushQuad(slopes, at(a0, eaveM, -hw), at(a1, eaveM + toothM, -hw), at(a1, eaveM + toothM, hw), at(a0, eaveM, hw));
    pushQuad(glazing, at(a1, eaveM, -hw), at(a1, eaveM, hw), at(a1, eaveM + toothM, hw), at(a1, eaveM + toothM, -hw));
    pushTri(ends, at(a0, eaveM, -hw), at(a1, eaveM, -hw), at(a1, eaveM + toothM, -hw));
    pushTri(ends, at(a0, eaveM, hw), at(a1, eaveM + toothM, hw), at(a1, eaveM, hw));
  }
  return { slopes, glazing, ends };
}

/** Wall height intervals: bands claim their own ranges; the rest is plain wall. */
function wallIntervals(baseM, topM, bands) {
  const sorted = [...bands].filter(b => b.toM > b.fromM).sort((a, b) => a.fromM - b.fromM);
  const intervals = [];
  let y = baseM;
  for (const band of sorted) {
    const from = Math.max(band.fromM, y), to = Math.min(band.toM, topM);
    if (to <= from) continue;
    if (from > y) intervals.push({ from: y, to: from });
    intervals.push({ from, to, band });
    y = to;
  }
  if (y < topM) intervals.push({ from: y, to: topM });
  return intervals;
}

function concatMeshes(meshes) {
  return { primitive: 'mesh', positions: meshes.flatMap(mesh => mesh.positions) };
}

/**
 * Build one Navy building from its footprint.
 *
 * Options: footprint ([lon, lat] ring), heightM (eave / wall top), roof ('flat' | 'gable' |
 * 'sawtooth'), ridgeM, toothM, toothPitchM, parapetM, plinthM, material, roofMaterial, color,
 * roofColor, bands ([{ fromM, toM, material, color }]), towers ([{ sizeM: [w, d], heightM,
 * offsetM: [along, across], color, material }]), roofRail ({ heightM, color }).
 */
export function buildNavyBuilding(id, frame, projection, options = {}) {
  const {
    footprint,
    heightM = 8,
    roof = 'flat',
    parapetM = roof === 'flat' ? 0.9 : 0,
    plinthM = 2.5,
    color = '#c9c0ae',
    roofColor = '#6d7176',
    material,
    roofMaterial,
    bands = [],
    towers = [],
    roofRail,
    minElevationM = 0.25,
  } = options;
  if (!Array.isArray(footprint) || footprint.length < 3) throw new Error(`Navy building ${id} needs a footprint`);
  const ring = sceneRing(projection, footprint);
  // Outer rings wind clockwise in scene X/Z (same convention the live footprints use).
  const outer = ringArea(ring) > 0 ? [...ring].reverse() : ring;
  const anchor = centroid(outer);
  const meta = { center: anchor, terrainSolidAnchor: anchor, terrainMinElevationM: minElevationM };
  const part = (suffix, geometry, partColor, partMaterial, extra = {}) => ({
    name: `${id}-${suffix}`,
    color: partColor,
    geometry,
    ...(partMaterial && { material: partMaterial }),
    ...meta,
    ...extra,
  });

  const meshes = [];
  const intervals = wallIntervals(-plinthM, heightM + parapetM, bands);
  const plain = intervals.filter(i => !i.band).map(i => footprintWalls([outer], i.from, i.to - i.from));
  meshes.push(part('walls', concatMeshes(plain), color, material));
  intervals.filter(i => i.band).forEach((interval, index) => {
    const { band } = interval;
    meshes.push(part(`band-${index + 1}`, footprintWalls([outer], interval.from, interval.to - interval.from),
      band.color ?? '#3b4650', band.material));
  });

  const box = orientedBox(outer);
  if (roof === 'gable') {
    const { roof: slopes, gables } = gableRoof(box, heightM, options.ridgeM ?? heightM + box.width * 0.25);
    meshes.push(part('roof', { primitive: 'mesh', positions: slopes }, roofColor, roofMaterial));
    meshes.push(part('gables', { primitive: 'mesh', positions: gables }, color, material));
    meshes.push(part('ceiling', surfaceMesh([outer], heightM), roofColor));
  } else if (roof === 'sawtooth') {
    const { slopes, glazing, ends } = sawtoothRoof(box, heightM, options.toothM ?? 3.5, options.toothPitchM ?? 9);
    meshes.push(part('ceiling', surfaceMesh([outer], heightM), roofColor));
    meshes.push(part('roof', { primitive: 'mesh', positions: slopes }, roofColor, roofMaterial));
    meshes.push(part('roof-glazing', { primitive: 'mesh', positions: glazing }, '#40505c', options.glazingMaterial));
    meshes.push(part('roof-ends', { primitive: 'mesh', positions: ends }, color, material));
  } else {
    meshes.push(part('roof', surfaceMesh([outer], heightM), roofColor, roofMaterial));
  }

  const at = boxFrame(box);
  towers.forEach((tower, index) => {
    const [w, d] = tower.sizeM ?? [6, 6];
    const [oa, oc] = tower.offsetM ?? [0, 0];
    const positions = [];
    addBox(positions, at, oa - w / 2, heightM - 0.5, oc - d / 2, oa + w / 2, tower.heightM, oc + d / 2);
    meshes.push(part(`tower-${index + 1}`, { primitive: 'mesh', positions }, tower.color ?? color, tower.material));
  });
  if (roofRail) {
    // Roof-edge monorail (Building 253 carried an electrically driven window-cleaning carrier on one).
    const rail = [];
    const y = heightM + (roofRail.heightM ?? 2.4);
    const hl = box.length / 2 + 0.8, hw = box.width / 2 + 0.8;
    addBox(rail, at, -hl, y, -hw - 0.3, hl, y + 0.6, -hw + 0.3);
    addBox(rail, at, -hl, y, hw - 0.3, hl, y + 0.6, hw + 0.3);
    addBox(rail, at, -hl - 0.3, y, -hw, -hl + 0.3, y + 0.6, hw);
    addBox(rail, at, hl - 0.3, y, -hw, hl + 0.3, y + 0.6, hw);
    for (let a = -hl; a <= hl + 1e-6; a += box.length / Math.max(1, Math.round(box.length / 10))) {
      for (const c of [-hw, hw]) addBox(rail, at, a - 0.25, heightM, c - 0.25, a + 0.25, y, c + 0.25);
    }
    meshes.push(part('roof-rail', { primitive: 'mesh', positions: rail }, roofRail.color ?? '#5b6670', undefined,
      { metalness: 0.4, roughness: 0.55 }));
  }
  return meshes;
}
