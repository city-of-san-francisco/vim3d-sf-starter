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
 * Tiered Navy building: a full-footprint first floor plus a second-floor volume over one end only,
 * with a flat roof over the rest. Layout is described in the plan's own terms (west / east along the
 * long axis, north / south across it) and mapped onto the real DataSF footprint, so the footprint
 * stays ground truth for size and orientation while `plan` supplies proportions, doors and windows.
 *
 * plan: { upperFraction, firstFloorM, secondFloorM, ridgeM, parapetM, windows: [{ side, at: [..],
 *   level, widthM }], doors: [{ side, at, level, widthM, heightM }], landings: [{ side, at, level,
 *   widthM, depthM, stair }] }. For `north`/`south` sides `at` is a 0..1 fraction from the west end;
 * for `west`/`east`/`upper-east` sides it is a 0..1 fraction from the north edge. Level 0 is the first floor.
 */
function buildTieredBuilding(id, projection, options, outer, meta, part) {
  const { plan, color = '#c9c0ae', roofColor = '#6d7176', material, roofMaterial, plinthM = 2.5 } = options;
  const [lon, lat] = options.footprint[0];
  const origin = projection.scene(projection.eastNorth([lon, lat]));
  const delta = to => {
    const p = projection.scene(projection.eastNorth(to));
    const d = [p[0] - origin[0], p[1] - origin[1]];
    const len = Math.hypot(...d);
    return [d[0] / len, d[1] / len];
  };
  const east = delta([lon + 1e-4, lat]);
  const south = delta([lon, lat - 1e-4]);
  const box = orientedBox(outer);
  const flip = box.axis[0] * east[0] + box.axis[1] * east[1] < 0 ? -1 : 1;
  const axis = [box.axis[0] * flip, box.axis[1] * flip];
  const cross = [-axis[1], axis[0]];
  const southSign = cross[0] * south[0] + cross[1] * south[1] >= 0 ? 1 : -1;
  const at = boxFrame({ center: box.center, axis, cross });
  // Rectangle with the footprint's own area (the bounding box overshoots a slightly skewed ring).
  const length = box.length, width = Math.abs(ringArea(outer)) / box.length;
  const hl = length / 2, hw = width / 2;
  const h1 = plan.firstFloorM ?? 3.4, h2 = h1 + (plan.secondFloorM ?? 3), parapetM = plan.parapetM ?? 0.5;
  const aSplit = -hl + length * (plan.upperFraction ?? 0.575);
  const ring = (a0, a1) => {
    const r = [[a0, -hw], [a1, -hw], [a1, hw], [a0, hw]].map(([a, c]) => { const p = at(a, 0, c); return [p[0], p[2]]; });
    return ringArea(r) > 0 ? r.reverse() : r;
  };
  const full = ring(-hl, hl), upper = ring(-hl, aSplit), lowerEast = ring(aSplit, hl);
  const cs = side => side === 'south' ? southSign * hw : -southSign * hw; // across-axis position of a N/S wall
  const meshes = [];
  const add = (suffix, positions, partColor, partMaterial, extra) => {
    if (positions.length) meshes.push(part(suffix, { primitive: 'mesh', positions }, partColor, partMaterial, extra));
  };

  // Walls: first floor (below grade plinth to h1) around the full footprint, second floor around the west volume.
  const walls = [...footprintWalls([full], -plinthM, h1 + plinthM).positions,
    ...footprintWalls([upper], h1, h2 - h1).positions];
  add('walls', walls, color, material);

  // Roofs: flat deck over the east first floor with a parapet; low-slope gable over the second-floor volume.
  meshes.push(part('roof-flat', surfaceMesh([lowerEast], h1), roofColor, roofMaterial));
  const parapet = [];
  for (const [a0, c0, a1, c1] of [[aSplit, -hw, hl, -hw + 0.25], [aSplit, hw - 0.25, hl, hw],
    [hl - 0.25, -hw, hl, hw]]) addBox(parapet, at, a0, h1, c0, a1, h1 + parapetM, c1);
  add('parapet', parapet, color, material);
  const upperBox = { center: at((-hl + aSplit) / 2, 0, 0).filter((_, i) => i !== 1), axis, cross,
    length: aSplit + hl, width };
  const { roof: slopes, gables } = gableRoof(upperBox, h2, plan.ridgeM ?? h2 + 1.2, 0.4);
  add('roof', slopes, roofColor, roofMaterial);
  add('gables', gables, color, material);
  meshes.push(part('ceiling', surfaceMesh([upper], h2), roofColor));

  // Facade elements.
  const levelBase = level => level > 0 ? h1 : 0;
  const placeFacade = (positions, side, pos, widthM, y0, y1, depth = 0.08) => {
    if (side === 'north' || side === 'south') {
      const a = -hl + pos * length, c = cs(side), dir = Math.sign(c);
      addBox(positions, at, a - widthM / 2, y0, Math.min(c, c + dir * depth), a + widthM / 2, y1, Math.max(c, c + dir * depth));
    } else {
      // `upper-east` is the east face of the second-floor volume, which looks onto the flat roof.
      const a = side === 'west' ? -hl : side === 'east' ? hl : aSplit, dir = side === 'west' ? -1 : 1;
      const c = (-southSign) * hw + southSign * pos * width; // 0 = north edge, 1 = south edge
      addBox(positions, at, Math.min(a, a + dir * depth), y0, c - widthM / 2, Math.max(a, a + dir * depth), y1, c + widthM / 2);
    }
  };
  const windows = [], doors = [], landings = [], steps = [];
  for (const spec of plan.windows ?? []) {
    const base = levelBase(spec.level ?? 0);
    for (const pos of spec.at) placeFacade(windows, spec.side, pos, spec.widthM ?? 1.5, base + 0.9, base + (spec.heightM ?? 1.6) + 0.9);
  }
  for (const spec of plan.doors ?? []) {
    const base = levelBase(spec.level ?? 0);
    for (const pos of Array.isArray(spec.at) ? spec.at : [spec.at]) placeFacade(doors, spec.side, pos, spec.widthM ?? 1.6, base, base + (spec.heightM ?? 2.1), 0.1);
  }
  for (const spec of plan.landings ?? []) {
    const base = levelBase(spec.level ?? 0), w = spec.widthM ?? 2.4, d = spec.depthM ?? 1.6;
    const a = spec.side === 'west' ? -hl : hl, dir = spec.side === 'west' ? -1 : 1;
    const c = (-southSign) * hw + southSign * spec.at * width;
    addBox(landings, at, Math.min(a, a + dir * d), base - 0.2, c - w / 2, Math.max(a, a + dir * d), base, c + w / 2);
    if (spec.stair) {
      // Straight stair running along the wall, southwards from the landing, down to grade.
      const count = Math.ceil(base / 0.19), tread = 0.27, step = southSign;
      for (let i = 0; i < count; i++) {
        const top = base - (i + 1) * (base / count);
        const c0 = c + step * (w / 2 + i * tread), c1 = c0 + step * tread;
        addBox(steps, at, Math.min(a, a + dir * 1.1), -0.3, Math.min(c0, c1), Math.max(a, a + dir * 1.1), Math.max(top, 0.05), Math.max(c0, c1));
      }
    }
  }
  add('windows', windows, '#5b6670', 'hps-steel-sash-windows');
  add('doors', doors, '#3f3b36');
  add('landings', landings, '#8d8a84');
  add('stair', steps, '#8d8a84');
  return meshes;
}

/**
 * Build one Navy building from its footprint.
 *
 * Options: footprint ([lon, lat] ring), heightM (eave / wall top), roof ('flat' | 'gable' |
 * 'sawtooth'), ridgeM, toothM, toothPitchM, parapetM, plinthM, material, roofMaterial, color,
 * roofColor, bands ([{ fromM, toM, material, color }]), towers ([{ sizeM: [w, d], heightM,
 * offsetM: [along, across], color, material }]), roofRail ({ heightM, color }), plan (tiered first-floor + west second-floor layout, see buildTieredBuilding).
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

  if (options.plan) return buildTieredBuilding(id, projection, options, outer, meta, part);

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
