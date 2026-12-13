import { localProjection } from '../geometry.mjs';
import { buildLayers } from '../layers.mjs';

export const EMBARCADERO_STAGES = Object.freeze({
  baselineM: 0.95,
  kingTideM: 2.6,
  storm100yrM: 3.7,
  extremeSurgeM: 4.6,
});

export const FLOOD_EXPOSURE_TIERS = Object.freeze({
  submerged: {
    id: 'submerged',
    label: 'Submerged at King Tide + 24" SLR',
    color: '#c95c3c',
  },
  inundated: {
    id: 'inundated',
    label: 'Inundated at 66" SLR + 100-Yr Storm',
    color: '#d98f4e',
  },
  threatened: {
    id: 'threatened',
    label: 'Threatened at Extreme Surge',
    color: '#d8be89',
  },
  dry: {
    id: 'dry',
    label: 'Dry Upland Above Extreme Surge',
    color: '#cfd5dc',
  },
});

function ringCentroid(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  let sumLon = 0;
  let sumLat = 0;
  const count = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.length - 1
    : ring.length;
  if (count <= 0) return null;
  for (let i = 0; i < count; i++) {
    sumLon += ring[i][0];
    sumLat += ring[i][1];
  }
  return [sumLon / count, sumLat / count];
}

export function centroidOfGeometry(geometry) {
  if (!geometry) return null;
  if (geometry.type === 'Point' && Array.isArray(geometry.coordinates)) {
    return [geometry.coordinates[0], geometry.coordinates[1]];
  }
  if (geometry.type === 'Polygon') return ringCentroid(geometry.coordinates?.[0]);
  if (geometry.type === 'MultiPolygon') return ringCentroid(geometry.coordinates?.[0]?.[0]);
  return null;
}

export function sampleGridMsl(grid, x, z, datumM = 0) {
  const { columns, rows, origin: [x0, z0], spacing: [dx, dz], heights } = grid;
  const u = (x - x0) / dx;
  const v = (z - z0) / dz;
  if (u < 0 || v < 0 || u > columns - 1 || v > rows - 1) return null;
  const c0 = Math.min(columns - 2, Math.max(0, Math.floor(u)));
  const r0 = Math.min(rows - 2, Math.max(0, Math.floor(v)));
  const fu = u - c0;
  const fv = v - r0;
  const h00 = heights[r0 * columns + c0];
  const h10 = heights[r0 * columns + c0 + 1];
  const h01 = heights[(r0 + 1) * columns + c0];
  const h11 = heights[(r0 + 1) * columns + c0 + 1];
  return (h00 * (1 - fu) * (1 - fv) + h10 * fu * (1 - fv) + h01 * (1 - fu) * fv + h11 * fu * fv) + datumM;
}

export function classifyElevationTier(groundMslM, stages = EMBARCADERO_STAGES) {
  if (!Number.isFinite(groundMslM)) return 'dry';
  if (groundMslM < stages.kingTideM) return 'submerged';
  if (groundMslM < stages.storm100yrM) return 'inundated';
  if (groundMslM < stages.extremeSurgeM) return 'threatened';
  return 'dry';
}

export function classifyBuildingInundation(dataset, { origin, grid, datumM = 0, stages = EMBARCADERO_STAGES }) {
  const projection = localProjection(origin);
  const groups = { submerged: [], inundated: [], threatened: [], dry: [] };
  const summary = { total: 0, submerged: 0, inundated: 0, threatened: 0, dry: 0, minGroundM: Infinity, maxGroundM: -Infinity };
  const features = Array.isArray(dataset) ? dataset : (dataset?.features ?? []);

  for (const feature of features) {
    const center = centroidOfGeometry(feature?.geometry);
    if (!center) continue;
    const [x, z] = projection.scene(projection.eastNorth(center));
    const groundMslM = grid ? sampleGridMsl(grid, x, z, datumM) : null;
    const tier = classifyElevationTier(groundMslM, stages);
    groups[tier].push({
      ...feature,
      properties: {
        ...feature.properties,
        flood_tier: tier,
        ground_msl_m: groundMslM === null ? null : Number(groundMslM.toFixed(2)),
      },
    });
    summary.total++;
    summary[tier]++;
    if (Number.isFinite(groundMslM)) {
      if (groundMslM < summary.minGroundM) summary.minGroundM = Number(groundMslM.toFixed(2));
      if (groundMslM > summary.maxGroundM) summary.maxGroundM = Number(groundMslM.toFixed(2));
    }
  }
  return { groups, summary };
}

export function buildInundationBuildings(dataset, frame, materials, options = {}) {
  const { grid, datumM = 0, stages = EMBARCADERO_STAGES, fallbackHeightM = 12, prefix = 'bldg', excludeLandmarks } = options;
  const { groups } = classifyBuildingInundation(dataset, { origin: frame.origin, grid, datumM, stages });
  const layers = Object.entries(groups)
    .filter(([, features]) => features.length > 0)
    .map(([tier, features]) => ({
      ...dataset,
      features,
      layer: {
        kind: 'buildings',
        source: dataset.id,
        color: FLOOD_EXPOSURE_TIERS[tier].color,
        fallbackHeightM,
        meshNamePrefix: `${prefix}-${tier}`,
        ...(excludeLandmarks ? { excludeLandmarks } : {}),
      },
    }));
  if (!layers.length) return [];
  return buildLayers(
    { heightScale: 1, origin: frame.origin, bbox: frame.bbox },
    frame.projection,
    frame.bounds,
    layers,
    materials,
    undefined,
    { ground: false, excludeLandmarks: excludeLandmarks ?? [] },
  );
}
