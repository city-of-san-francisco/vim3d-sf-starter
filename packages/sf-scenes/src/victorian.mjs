import { architecturalPositions } from '@constructive-3d/core';
import { explicitOpenings, facadeGeometry, wallFrame } from './facade.mjs';
import { clipRing, extent } from './geometry.mjs';
import { featureSeed } from './map-features.mjs';
import { footprintWalls, ringArea, surfaceMesh } from './meshes.mjs';
import { derive, random } from './victorian/grammar.mjs';
import { MeshBuilder } from './victorian/mesh-builder.mjs';
import { STEP_RISE, STEP_RUN, baseRules } from './victorian/styles/base.mjs';
import { pickStyle } from './victorian/styles/index.mjs';
import { evaluateGeoNode } from './c3d-nodes.mjs';

export { registerVictorianStyle, victorianStyles } from './victorian/styles/index.mjs';

const defaultPalettes = [
  ['#d89582', '#fff0d3', '#704c4b'], ['#8cad87', '#f2e8ca', '#526454'],
  ['#86b4c8', '#f4e8d5', '#504f61'], ['#e5b66a', '#fff1ca', '#665857'],
  ['#b89ac5', '#f8eadb', '#574e68'], ['#8fc2b3', '#f5e8cb', '#4c6261'],
  ['#c97a76', '#f8e2c4', '#654b54'],
];

function merge(meshes) {
  const positions = [], indices = [];
  for (const mesh of meshes) {
    const offset = positions.length / 3;
    for (const value of mesh.positions) positions.push(value);
    for (const index of mesh.indices ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)) {
      indices.push(index + offset);
    }
  }
  return { primitive: 'mesh', positions, indices };
}

function nearestStreet([x, z], streets) {
  let distance = Infinity;
  for (const [[ax, az], [bx, bz]] of streets) {
    const dx = bx - ax, dz = bz - az;
    const square = dx * dx + dz * dz;
    if (!square) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square));
    distance = Math.min(distance, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2);
  }
  return distance;
}

export function streetSegments(features, projection) {
  return features.flatMap(({ geometry }) => {
    if (!geometry) return [];
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    return lines.flatMap(line => {
      const points = line.map(projection.eastNorth).map(projection.scene);
      return points.slice(1).map((point, i) => [points[i], point]);
    });
  });
}

function frontFrame(ring, streets) {
  let closest;
  const sign = Math.sign(ringArea(ring));
  for (const [edge, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(edge + 1) % ring.length];
    const width = Math.hypot(bx - ax, bz - az);
    if (width < 3) continue;
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    const ux = (bx - ax) / width, uz = (bz - az) / width;
    const nx = sign * uz, nz = -sign * ux;
    const score = streets.length ? Math.sqrt(nearestStreet([x + 2 * nx, z + 2 * nz], streets))
      - 0.35 * Math.min(width, 22.5) : -width;
    if (!closest || score < closest.score) {
      closest = { edge, score, width, point: (u, v) => [x + ux * u + nx * v, z + uz * u + nz * v],
        local: ([px, pz]) => [(px - x) * ux + (pz - z) * uz, (px - x) * nx + (pz - z) * nz] };
    }
  }
  return closest;
}

function roofMesh(ring, frame, eaves, rise, hip) {
  const local = ring.map(frame.local);
  const [minX, minZ, maxX, maxZ] = extent(local);
  const ridge = (minX + maxX) / 2;
  const half = (maxX - minX) / 2;
  const hipRun = Math.min(half, (maxZ - minZ) / 3);
  const height = (x, z) => eaves + rise * Math.max(0, Math.min(1 - Math.abs(x - ridge) / half,
    hip ? Math.min((z - minZ) / hipRun, (maxZ - z) / hipRun) : 1));
  const flat = surfaceMesh([local], eaves);
  const strips = hip ? [minZ, minZ + hipRun, maxZ - hipRun, maxZ] : [minZ, maxZ];
  const pieces = [];
  // Subdivide the footprint at the ridge and hip planes before raising the roof.
  for (let i = 0; i < flat.indices.length; i += 3) {
    const triangle = flat.indices.slice(i, i + 3).map(index => local[index]);
    for (const [left, right] of [[minX, ridge], [ridge, maxX]]) {
      for (let j = 1; j < strips.length; j++) {
        const region = clipRing(triangle, [left, strips[j - 1], right, strips[j]]);
        if (Math.abs(ringArea(region)) < 1e-8) continue;
        const piece = surfaceMesh([region], eaves);
        const flipped = ringArea([frame.point(0, 0), frame.point(1, 0), frame.point(0, 1)]) < 0;
        if (flipped) for (let k = 0; k < piece.indices.length; k += 3) {
          [piece.indices[k], piece.indices[k + 1]] = [piece.indices[k + 1], piece.indices[k]];
        }
        piece.positions = region.flatMap(([u, v]) => {
          const [x, z] = frame.point(u, v);
          return [x, height(u, v), z];
        });
        pieces.push(piece);
      }
    }
  }
  const positions = [];
  const ccw = ringArea(ring) > 0;
  for (const [[ax, az], [bx, bz]] of local.map((p, i) => [p, local[(i + 1) % local.length]])) {
    const dx = bx - ax, dz = bz - az;
    const cuts = [0, ...new Set([(ridge - ax) / dx, ...strips.slice(1, -1).map(z => (z - az) / dz)]
      .filter(t => t > 0 && t < 1))].sort((a, b) => a - b).concat(1);
    const profile = cuts.map(t => {
      const u = ax + t * dx, v = az + t * dz;
      const [x, z] = frame.point(u, v);
      return [[x, eaves, z], [x, height(u, v), z]];
    });
    for (let i = 1; i < profile.length; i++) {
      const [a, topA] = profile[i - 1], [b, topB] = profile[i];
      if (topB[1] > eaves) positions.push(...a, ...(ccw ? [...topB, ...b] : [...b, ...topB]));
      if (topA[1] > eaves) positions.push(...a, ...(ccw ? [...topA, ...topB] : [...topB, ...topA]));
    }
  }
  return merge([...pieces, { positions }]);
}

function nativeRoof(ring, frame, eaves, rise, hip) {
  const local = ring.map(frame.local);
  const [left, back, right, front] = extent(local);
  const width = right - left, depth = front - back;
  const sideTolerance = Math.min(0.45, Math.min(width, depth) * 0.06);
  // Allow small chamfers, but do not bridge deep recesses or missing corners.
  if (Math.abs(ringArea(local)) < width * depth * 0.95
    || [[left, back], [left, front], [right, back], [right, front]].some(([u, v]) =>
      !local.some(([x, z]) => Math.hypot(x - u, z - v) <= 2 * sideTolerance))
    || local.some(([u, v]) => Math.min(u - left, right - u, v - back, front - v) > sideTolerance)) return;
  const midpoint = [(left + right) / 2, (back + front) / 2];
  const positions = architecturalPositions(hip ? 'hip' : 'gable', [width, depth, rise, 0]);
  const reflected = ringArea([frame.point(0, 0), frame.point(1, 0), frame.point(0, 1)]) < 0;
  const builder = new MeshBuilder(frame);
  for (let i = 0; i < positions.length; i += 9) {
    const order = reflected ? [0, 6, 3] : [0, 3, 6];
    builder.face(order.map(j => [positions[i + j] + midpoint[0], positions[i + j + 1] + eaves,
      positions[i + j + 2] + midpoint[1]]));
  }
  return builder.mesh();
}

/**
 * San Francisco Victorians from simple extrusions. The footprint is
 * extruded as-is; the street frontage is split into 25 ft lots and each lot
 * is derived by a parametric grammar (see `victorian/grammar.mjs`) whose
 * style modules (Italianate, Stick-Eastlake, Queen Anne, Edwardian) rewrite
 * the bay, entry and roofline into boxes, prisms and extruded profiles.
 */
export function victorianParts({ id, ring, height, base, streets, options }) {
  if (Math.abs(ringArea(ring)) > (options.maxAreaM2 ?? 320) || height < (options.minHeightM ?? 5)
    || height > (options.maxHeightM ?? 14)) return [];
  const frame = frontFrame(ring, streets);
  if (!frame || frame.width < 4) return [];
  const seed = featureSeed(id);
  const rng = random(seed);
  const style = pickStyle(rng(), options.styles);
  const facadeOptions = options.facade ?? {};
  const {
    bayWidthM, floor_height: storeyHeight = 3.3, style: windowStyle = 'victorian', depth: recess = 0.2,
  } = facadeOptions;
  const mode = facadeOptions.cutBuildingIds?.includes(id) ? 'cut' : facadeOptions.mode ?? 'inset';
  const { width: windowWidth, height: windowHeight } = facadeOptions;
  if ([bayWidthM, windowWidth, windowHeight].some(value => value !== undefined && !(value > 0 && Number.isFinite(value)))
    || !(storeyHeight > 0 && Number.isFinite(storeyHeight)) || !(recess > 0 && Number.isFinite(recess))
    || !['generic', 'victorian'].includes(windowStyle) || !['inset', 'cut'].includes(mode)) {
    throw new RangeError('Invalid Victorian facade options');
  }
  const palettes = options.palettes ?? defaultPalettes;
  const first = seed % palettes.length;
  const [facade, trim, accent] = palettes[first];
  const pitched = style.roof === 'pitched';
  const rise = pitched ? Math.min(height * 0.31, 1.9 + rng() * 0.9) : 0;
  const parapet = pitched ? 0 : Math.min(1.1, 0.7 + rng() * 0.4);
  const wall = height - rise - parapet;
  const garage = !!style.garage || ((options.garageShare ?? 0.2) > rng() && wall >= 8);
  const podium = garage ? Math.min(2.9, wall * 0.3) : Math.min(1.8, Math.max(0.9, wall * 0.16));
  const storeys = Math.max(1, Math.min(3, Math.round((wall - podium) / storeyHeight)));
  const count = Math.max(1, Math.round(frame.width / (options.lotWidthM ?? bayWidthM ?? 7.62)));
  const lotWidth = frame.width / count;
  const mirror = rng() < 0.5;
  const lots = Array.from({ length: count }, (_, i) => ({
    l: i * lotWidth - frame.width / 2, r: (i + 1) * lotWidth - frame.width / 2,
    palette: (first + i) % palettes.length, mirror: mirror !== (i % 2 === 1),
    tower: pitched && lotWidth >= 6 && rng() < (options.towerShare ?? 0.35),
  }));
  const context = {
    style, garage, base, podiumTop: base + podium, eaves: base + wall, frontTop: base + height,
    floorHeight: (wall - podium) / storeys, base_rules: baseRules,
    windowWidth: { front: facadeOptions.width ?? 0.95, bay: facadeOptions.width ?? 1 }, windowHeight: facadeOptions.height,
  };
  const rules = { ...baseRules, ...style.rules };
  const builders = new Map();
  const builder = key => builders.get(key) ?? builders.set(key, new MeshBuilder(frame)).get(key);
  const cut = mode === 'cut';
  const mass = { primitive: 'extrude', footprint: ring, base, height: wall };
  const cutters = [], frontageCutters = [], bayVolumes = new Map(), courses = [];
  let facetIndex = ring.length;
  // Walls go through src/facade.mjs, so their windows are inset or cut like any other facade.
  const addWall = (key, [a, b, normal, y, top, faceOpenings], recessLimit, solid) => {
    let openings = faceOpenings;
    const segment = facingWall(frame, a, b, normal);
    if (!segment) return;
    const depth = Math.min(recess, recessLimit);
    // Inset glazing sits in front of the wall; a cut needs room behind it, so a face too shallow to cut stays solid.
    if (mode === 'cut' && recessLimit < 0.01) openings = [];
    const records = openings.map(({ u, v, kind = 'window' }) => ({
      facetIndex: facetIndex++, u, v, depth, mode, kind, doubleHung: kind === 'window' && windowStyle === 'victorian',
    }));
    const pieces = facadeGeometry(segment, y, top, records, {
      ...facadeOptions, emitBooleanCutters: Boolean(solid) || facadeOptions.emitBooleanCutters, buildSiding: !solid,
    });
    if (!solid) builder(key).append(pieces.siding);
    else {
      solid.push(...pieces.cutters);
      if (top > context.eaves && solid === frontageCutters) {
        builder(key).append(facadeGeometry(segment, context.eaves, top, []).siding);
      }
    }
    builder('trim').append(pieces.trim);
    builder('windows').append(pieces.infill);
    if (facadeOptions.emitBooleanCutters) cutters.push(...pieces.cutters);
  };
  for (const lot of lots) {
    const shapes = derive({ s: 'Lot', ...lot }, rules, context);
    const front = shapes.filter(({ shape }) => shape === 'opening').map(({ args }) => args);
    for (const symbol of shapes) {
      const { shape, part, args } = symbol;
      const key = part === 'body' ? `body:${lot.palette}` : part;
      if (shape === 'opening') continue;
      if (cut && symbol.beltCourse) courses.push(projectedCourse(frame, args, mass));
      else if (shape !== 'wall') builder(key)[shape](...args);
      else if (symbol.front) {
        const [a] = args;
        const openings = front.map(({ u: [l, r], ...rest }) => ({ ...rest, u: [l - a[0], r - a[0]] }));
        addWall(key, [...args.slice(0, 5), openings], Infinity, cut ? frontageCutters : undefined);
      } else {
        let volume;
        if (cut && symbol.footprint) {
          volume = bayVolumes.get(symbol.footprint);
          if (!volume) {
            const footprint = symbol.footprint.map(point => frame.point(...point));
            volume = { palette: lot.palette, base: { primitive: 'extrude', footprint, base: args[3], height: args[4] - args[3] }, cutters: [] };
            bayVolumes.set(symbol.footprint, volume);
          }
        }
        addWall(key, args, symbol.recess ?? Infinity, volume?.cutters);
      }
    }
  }
  // Solid walls are a native geo:stack, one storey per grammar floor; cut mode cuts the openings into an extruded mass.
  const storeyHeights = [podium, ...Array(storeys).fill((wall - podium) / storeys)];
  const mesh = part => (builders.get(part)?.empty === false ? builders.get(part).mesh() : undefined);
  const parts = [{
    suffix: 'facade', color: facade, geometry: cut ? explicitOpenings(mass, frontageCutters) : stackMassing(ring, frame, base, storeyHeights),
    frontage: [ring[frame.edge], ring[(frame.edge + 1) % ring.length]],
    plinthFootprint: plinthFootprint(ring, frame, podium, garage),
    ...(facadeOptions.emitBooleanCutters && { cutters }),
  }];
  if (pitched) {
    const hip = rng() < (options.hipShare ?? 0.5);
    const roof = nativeRoof(ring, frame, base + wall, rise, hip) ?? roofMesh(ring, frame, base + wall, rise, hip);
    parts.push({ suffix: hip ? 'hip-roof' : 'gable-roof', color: accent, geometry: mesh('roof') ? merge([roof, mesh('roof')]) : roof });
  }
  let frontage = 0;
  for (const [key, builder] of builders) {
    if (!key.startsWith('body:') || builder.empty) continue;
    parts.push({ suffix: `frontage-${++frontage}`, color: palettes[Number(key.slice(5))][0], geometry: builder.mesh() });
  }
  for (const [i, volume] of [...bayVolumes.values()].entries()) {
    parts.push({ suffix: `bay-${i + 1}`, color: palettes[volume.palette][0],
      geometry: explicitOpenings(volume.base, volume.cutters) });
  }
  for (const [i, geometry] of courses.entries()) parts.push({ suffix: `belt-${i + 1}`, color: trim, geometry });
  const trimMesh = pitched ? mesh('trim') : merge([parapetMesh(ring, context.eaves, parapet, cut ? frame.edge : undefined),
    mesh('trim')].filter(Boolean));
  if (trimMesh) parts.push({ suffix: 'trim', color: trim, geometry: trimMesh });
  if (mesh('accent')) parts.push({ suffix: 'accent', color: accent, geometry: mesh('accent') });
  if (mesh('windows')) parts.push({ suffix: 'windows', color: '#394753', geometry: mesh('windows') });
  for (const { suffix, geometry } of parts) {
    // The plain siding keeps the exact footprint vertices; the details are already on a millimetre grid.
    if (suffix !== 'facade' && geometry.positions) geometry.positions = geometry.positions.map(value => Math.round(value * 1000) / 1000 + 0);
  }
  return parts.filter(({ suffix, geometry }) => suffix === 'facade' || !geometry.positions || geometry.positions.length >= 9)
    .map(part => ({ ...part, style: style.id }));
}

/**
 * The footprint with its street edge pushed out under the deepest stoop the
 * podium can have (or just the garage door trim on a garage lot), so a plinth
 * built on it also carries what projects from the front wall at grade.
 */
function plinthFootprint(ring, frame, podium, garage) {
  const apron = garage ? 0.18 : 0.06 + STEP_RUN * Math.max(1, Math.min(9, Math.round(podium / STEP_RISE)));
  const next = (frame.edge + 1) % ring.length;
  const out = point => frame.point(frame.local(point)[0], apron);
  // Keep the original corners and add the apron outside them, so the plinth covers the whole footprint.
  return ring.flatMap((point, i) => i === frame.edge ? [point, out(point), out(ring[next])] : [point]);
}

/**
 * The footprint as a Constructive3D `geo:stack`, its street edge set 3 cm behind the
 * lot walls so the two never share a plane. Validated by the native node.
 */
function stackMassing(ring, frame, base, heights) {
  const next = (frame.edge + 1) % ring.length;
  const footprint = ring.map((point, i) => {
    if (i !== frame.edge && i !== next) return point;
    const [u, v] = frame.local(point);
    return frame.point(u, v - 0.03);
  });
  const props = { footprint, base, storeys: heights.map(height => ({ height })) };
  evaluateGeoNode('geo:stack', props);
  return { primitive: 'stack', ...props };
}

function projectedCourse(frame, [left, right, , depth, y, height], mass) {
  const [x, z] = frame.point(left, 0);
  const [endX, endZ] = frame.point(right, 0);
  const [outerX, outerZ] = frame.point(left, 1);
  // Keep the ray start outside the facade after scene serialization rounds the plane.
  const [planeX, planeZ] = frame.point(left, 0.001);
  const length = right - left;
  const dx = (endX - x) / length, dz = (endZ - z) / length;
  const direction = (outerX - x) * dz - (outerZ - z) * dx > 0 ? 1 : -1;
  const offset = 0.04;
  return {
    primitive: 'sweep', profileClosed: false,
    profile: [[depth - offset, 0], [-offset - 0.005, height]],
    inputs: { path: {
      primitive: 'project', offset, spacing: length + 1,
      plane: { origin: [planeX, y, planeZ], u: [direction * dx, 0, direction * dz], v: [0, 1, 0] },
      drawing: { kind: 'curve', vertices: direction > 0 ? [[0, 0], [length, 0]] : [[-length, 0], [0, 0]] },
      inputs: { target: mass },
    } },
    bounds: { min: [Math.min(x, endX) - depth, y, Math.min(z, endZ) - depth],
      max: [Math.max(x, endX) + depth, y + height, Math.max(z, endZ) + depth] },
  };
}

/** A facade frame from plan point `a` to `b` whose outward side faces the plan `normal`. */
function facingWall(frame, a, b, normal) {
  const start = frame.point(...a), end = frame.point(...b);
  for (const outward of [1, -1]) {
    const segment = wallFrame(start, end, outward);
    if (!segment) return;
    const [x, , z] = segment.point(segment.width / 2, 0, 1);
    const [u, v] = frame.local([x, z]);
    if ((u - (a[0] + b[0]) / 2) * normal[0] + (v - (a[1] + b[1]) / 2) * normal[1] > 0) return segment;
  }
}

/** A low parapet around the flat roof, behind the false front. */
function parapetMesh(ring, top, height, coveredEdge) {
  const walls = footprintWalls([ring], top, Math.min(0.5, height));
  if (coveredEdge !== undefined) {
    const edge = ringArea(ring) > 0 ? coveredEdge : (2 * ring.length - coveredEdge - 2) % ring.length;
    walls.positions.splice(edge * 18, 18);
  }
  return merge([walls, surfaceMesh([ring], top + 0.02)]);
}
