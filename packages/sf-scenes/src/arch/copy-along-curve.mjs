import { itemSeed } from '@fbp/spec';
import { buildBuilding } from '../building.mjs';
import { evaluateGeometry } from '../native-geometry.mjs';
import { groundTopM } from '../surface.mjs';
import { offsetCurves } from './curve-clearance.mjs';
import { curvePoints } from './curve-offset.mjs';
import { heightSampler } from './heightfield.mjs';
import { lotCollision } from './lot-collision.mjs';

const sides = { left: 1, right: -1 };
const maxCopies = 512;
const defaultPlan = { method: 'rectangle', widthM: 6, depthM: 8 };

function planCurve(curve) {
  const { points, closed } = curvePoints(curve);
  const vertices = points.filter(([x, , z], i) => {
    if (!closed && (i === 0 || i === points.length - 1)) return true;
    const [ax, , az] = points.at(i - 1), [bx, , bz] = points[(i + 1) % points.length];
    const ux = x - ax, uz = z - az, vx = bx - x, vz = bz - z;
    const dot = ux * vx + uz * vz;
    return !(dot > 0 && Math.abs(ux * vz - uz * vx) <= 1e-9 * dot);
  });
  if (closed) vertices.push(vertices[0]);
  return { ...curve, vertices };
}

export const lotBaselines = (curve, distance, miterLimit) =>
  distance ? offsetCurves(planCurve(curve), distance, miterLimit) : [curve];

function baseline(curve, spacing, allowDegenerate) {
  const path = curvePoints(curve, { allowDegenerate });
  if (!path) return null;
  const { points, closed } = path;
  if (closed) points.push(points[0]);
  let length = 0;
  const segments = points.slice(1).map(([x, , z], i) => {
    const [ax, , az] = points[i], dx = x - ax, dz = z - az;
    const span = Math.hypot(dx, dz);
    const segment = { start: length, ax, az, tx: dx / span, tz: dz / span };
    length += span;
    return segment;
  });
  const count = Math.max(1, Math.ceil(length / spacing));
  return { segments, count, pitch: length / count, vertices: points.map(([x, , z]) => [x, 0, z]) };
}

function localTemplate(floorPlan, footprint) {
  const { footprint: rings } = buildBuilding({ footprint }, { floorPlan });
  const [outer] = rings;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of outer) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return rings.map(ring => ring.map(([x, z]) => [x - (minX + maxX) / 2, z - (minZ + maxZ) / 2]));
}

function planLots({ curve, heightfield, footprint, road, leftBaselines, rightBaselines }, {
  spacing = 12, side = 'both', setbackM = 9, seed = 0, spacingJitterM = 0,
  sizeJitter = 0, floors = [1, 3], floorPlans = [footprint ? { method: 'footprint' } : defaultPlan],
  floorHeightM = 3, roadClearanceM = 0, towerChance = 0, towerFloors = floors, terrainBase = 'center',
} = {}, avoidCollisions) {
  const validFloors = range => Array.isArray(range) && range.length === 2 && range[0] <= range[1] &&
    Array.from(range).every(n => Number.isSafeInteger(n) && n > 0 && n <= 100);
  if (!Number.isFinite(spacing) || spacing <= 0 || !Number.isFinite(setbackM) || setbackM < 0 || !Number.isSafeInteger(seed)
    || !['left', 'right', 'both'].includes(side) || !Number.isFinite(spacingJitterM) || spacingJitterM < 0
    || !Number.isFinite(sizeJitter) || sizeJitter < 0 || sizeJitter >= 1 || !validFloors(floors) || !validFloors(towerFloors)
    || !Number.isFinite(towerChance) || towerChance < 0 || towerChance > 1 || !['center', 'footprint'].includes(terrainBase)
    || !Array.isArray(floorPlans) || !floorPlans.length || !Number.isFinite(floorHeightM) || floorHeightM <= 0
    || !Number.isFinite(roadClearanceM) || roadClearanceM < 0) {
    throw new Error('Invalid copy-along-curve options');
  }
  const lots = [], stats = { placed: 0, nudged: 0, rejected: 0 };
  if (!curve) return { lots, stats };
  const sampler = heightfield && heightSampler(heightfield);
  const path = setbackM ? planCurve(curve) : curve;
  const baselines = { left: leftBaselines, right: rightBaselines };
  const layouts = (side === 'both' ? ['left', 'right'] : [side]).flatMap(name =>
    (baselines[name] ?? lotBaselines(curve, sides[name] * setbackM)).flatMap(piece => {
      const row = baseline(piece, spacing, setbackM > 0 || baselines[name] !== undefined);
      return row ? [{ name, ...row }] : [];
    }));
  if (layouts.reduce((n, layout) => n + layout.count, 0) > maxCopies) {
    throw new Error(`Copy-along-curve exceeds its ${maxCopies} building budget`);
  }
  const templates = floorPlans.map(plan => localTemplate(plan, footprint));
  const accept = avoidCollisions ? lotCollision(road, path, roadClearanceM, Math.max(1, spacing)) : () => true;
  const sequences = new Map();
  for (const { name, segments, count, pitch, vertices } of layouts) {
    const nominalSamples = evaluateGeometry('geo:resample', { curve: { kind: 'curve', vertices } }, { count: 2 * count }).geometry;
    const sign = sides[name];
    if (!sequences.has(name)) sequences.set(name, { state: (seed ^ (sign === 1 ? 0x6c656674 : 0x72696768)) >>> 0, lot: 0 });
    const sequence = sequences.get(name);
    const next = () => (sequence.state = (Math.imul(1664525, sequence.state) + 1013904223) >>> 0) / 2 ** 32;
    const jitter = Math.min(spacingJitterM, pitch / 4);
    let segment = 0;
    for (let i = 0; i < count; i++) {
      const lot = ++sequence.lot;
      const center = pitch * (i + 0.5), nominal = center + (2 * next() - 1) * jitter;
      const size = 1 + (2 * next() - 1) * sizeJitter;
      const roll = next();
      const tower = roll < towerChance;
      const [minFloors, maxFloors] = tower ? towerFloors : floors;
      const floorRoll = tower ? roll / towerChance : (roll - towerChance) / (1 - towerChance);
      const floorCount = minFloors + Math.min(maxFloors - minFloors, Math.floor(floorRoll * (maxFloors - minFloors + 1)));
      const variantIndex = Math.floor(next() * templates.length);
      const rings = templates[variantIndex];
      const first = pitch * i, last = first + pitch;
      while (segment < segments.length - 1 && first >= segments[segment + 1].start) segment++;
      const proposals = avoidCollisions ? [nominal, nominal - pitch / 4, nominal + pitch / 4, first + pitch / 16, last - pitch / 16] : [nominal];
      const countBefore = lots.length;
      for (const [attempt, distance] of proposals.entries()) {
        if (distance <= first || distance >= last) continue;
        let at = segment;
        while (at < segments.length - 1 && distance >= segments[at + 1].start) at++;
        const { start, ax, az, tx: segmentX, tz: segmentZ } = segments[at];
        const sampleIndex = 2 * i + 1;
        const [nx, , nz] = nominalSamples.tangents[sampleIndex];
        const useNominal = center >= start && (at === segments.length - 1 || center < segments[at + 1].start)
          && nx === segmentX && nz === segmentZ;
        const [tx, tz] = useNominal ? [nx, nz] : [segmentX, segmentZ];
        const [px, , pz] = nominalSamples.vertices[sampleIndex];
        const x = useNominal ? px + (distance - center) * tx : ax + (distance - start) * tx;
        const z = useNominal ? pz + (distance - center) * tz : az + (distance - start) * tz;
        const centerBase = sampler ? sampler.sample([x, z]) : groundTopM;
        if (centerBase === null) continue;
        const placed = rings.map(ring => ring.map(([u, v]) => [
          x + sign * size * (u * tx - v * tz), z + sign * size * (u * tz + v * tx),
        ]));
        if (!accept(placed)) continue;
        const base = sampler && terrainBase === 'footprint' ? sampler.footprintBase(placed[0]) ?? centerBase : centerBase;
        lots.push({ sample: { position: [x, base, z], tangent: [sign * tx, 0, sign * tz],
          scale: [size, 1, size], lot: `${name}-${lot}` }, rings, placed, variantIndex, floorCount, floorHeightM });
        stats.placed++;
        if (attempt) stats.nudged++;
        break;
      }
      if (lots.length === countBefore) stats.rejected++;
    }
  }
  return { lots, stats };
}

export function buildingLots(inputs, options) {
  const { lots, stats } = planLots(inputs, options, true);
  const points = lots.map(({ sample, rings, variantIndex, floorCount, floorHeightM }, index) => ({
    ...sample,
    attributes: { ...options?.attributesByLot?.[sample.lot],
      variantIndex, floorPlan: { method: 'footprint', rings }, floorCount, floorHeightM,
      seed: itemSeed(options?.seed ?? 0, index), baseElevation: sample.position[1] },
  }));
  return { points, stats, meshes: [], sources: [] };
}

export function copyAlongCurve(inputs, options, id = 'curve-buildings') {
  const { lots } = planLots(inputs, options, Boolean(inputs.road || options?.roadClearanceM));
  const meshes = lots.flatMap(({ sample, placed, floorCount, floorHeightM }) =>
    buildBuilding({ footprint: placed, baseElevation: sample.position[1] }, {
      floorPlan: { method: 'footprint' }, floorCount, floorHeightM,
      color: options?.color ?? '#c8b8a5', instanceId: `${id}-${sample.lot}`,
    }).meshes);
  return { meshes, sources: [] };
}
