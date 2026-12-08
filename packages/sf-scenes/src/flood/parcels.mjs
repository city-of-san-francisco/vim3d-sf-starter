import { localProjection } from '../geometry.mjs';
import { mergedGeometry } from '../landmark-shapes.mjs';
import { classifyAssetRisk, resolveFloodScenario } from './scenarios.mjs';

function projectPoint(projection, point) {
  return projection.scene(projection.eastNorth(point));
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    const intersects = ((zi > z) !== (zj > z))
      && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}

function subdividePath(points, maxSpanM = 35) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    out.push(a);
    if (i === points.length - 1) break;
    const b = points[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > maxSpanM) {
      const steps = Math.ceil(len / maxSpanM);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return out;
}

function ribbonBox(a, b, widthM, yBottom, yTop) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len <= 1e-6) return null;
  const nx = (-dz / len) * (widthM / 2);
  const nz = (dx / len) * (widthM / 2);
  const v = [
    [a[0] + nx, yBottom, a[1] + nz],
    [b[0] + nx, yBottom, b[1] + nz],
    [b[0] - nx, yBottom, b[1] - nz],
    [a[0] - nx, yBottom, a[1] - nz],
    [a[0] + nx, yTop, a[1] + nz],
    [b[0] + nx, yTop, b[1] + nz],
    [b[0] - nx, yTop, b[1] - nz],
    [a[0] - nx, yTop, a[1] - nz],
  ];
  const tris = [
    [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4],
    [2, 3, 7], [2, 7, 6],
    [1, 2, 6], [1, 6, 5],
    [3, 0, 4], [3, 4, 7],
  ];
  const positions = [];
  const indices = [];
  for (const [i0, i1, i2] of tris) {
    const base = positions.length / 3;
    positions.push(...v[i0], ...v[i1], ...v[i2]);
    indices.push(base, base + 1, base + 2);
  }
  return { positions, indices };
}

/**
 * Build raised, terrain-hugging parcel outline ribbons for any set of named
 * redevelopment or coastal-analysis parcels.
 */
export function buildParcelOutlines(frame, options = {}) {
  const {
    parcels = [],
    prefix = 'parcel',
    widthM = 8,
    heightM = 2.4,
    liftM = 0.6,
    maxSpanM = 35,
  } = options;
  if (!Array.isArray(parcels) || !parcels.length) return [];

  const projection = frame.projection ?? localProjection(frame.origin);
  const meshes = [];

  for (const parcel of parcels) {
    const ring = parcel.polygon;
    if (!Array.isArray(ring) || ring.length < 3) continue;
    const pts = ring.map(pt => projectPoint(projection, pt));
    const first = pts[0];
    const last = pts[pts.length - 1];
    const closed = (first[0] === last[0] && first[1] === last[1]) ? pts : [...pts, first];
    const subdivided = subdividePath(closed, maxSpanM);
    const segments = [];
    for (let i = 0; i < subdivided.length - 1; i++) {
      const seg = ribbonBox(
        subdivided[i],
        subdivided[i + 1],
        parcel.widthM ?? widthM,
        liftM,
        liftM + (parcel.heightM ?? heightM),
      );
      if (seg) segments.push(seg);
    }
    if (!segments.length) continue;

    const color = parcel.color ?? '#f59e0b';
    meshes.push({
      name: `${prefix}-${parcel.id}-outline`,
      geometry: mergedGeometry(segments),
      color,
      ambient: color,
      terrainVertexGrade: true,
      parcelId: parcel.id,
      parcelLabel: parcel.label ?? parcel.id,
    });
  }

  return meshes;
}

/**
 * Quantify live DEM flood impact inside each named parcel polygon for a given
 * flood scenario (percent flooded, mean/max depth, ground elevation range, risk tier).
 */
export function analyzeParcelFloodImpact(grid, frame, parcels, options = {}) {
  if (!grid || !Array.isArray(parcels)) {
    throw new Error('analyzeParcelFloodImpact requires a DEM grid and parcels array');
  }
  const {
    scenario = 'slr-66-storm',
    waterLevelM,
    baseDatumOffsetM,
    datumM = 0,
    freeboardM = 0.5,
  } = options;

  const scenarioInput = typeof scenario === 'object' && scenario !== null ? { ...scenario } : { scenario };
  if (waterLevelM !== undefined) scenarioInput.waterLevelM = waterLevelM;
  if (baseDatumOffsetM !== undefined) scenarioInput.baseDatumOffsetM = baseDatumOffsetM;
  const resolved = resolveFloodScenario(scenarioInput);
  const waterElevationMslM = resolved.waterElevationMslM;

  const projection = frame.projection ?? localProjection(frame.origin);
  const { columns, rows, origin: [x0, z0], spacing: [dx, dz], heights } = grid;

  return {
    scenario: resolved,
    parcels: parcels.map(parcel => {
      const ring = (parcel.polygon ?? []).map(pt => projectPoint(projection, pt));
      if (ring.length < 3) {
        return {
          id: parcel.id,
          label: parcel.label ?? parcel.id,
          totalCells: 0,
          floodedCells: 0,
          floodedPct: 0,
          meanDepthM: 0,
          maxDepthM: 0,
          minGroundM: null,
          maxGroundM: null,
          status: 'dry',
        };
      }
      let totalCells = 0;
      let floodedCells = 0;
      let depthSum = 0;
      let maxDepthM = 0;
      let minGroundM = Infinity;
      let maxGroundM = -Infinity;

      for (let r = 0; r < rows; r++) {
        const z = z0 + r * dz;
        for (let c = 0; c < columns; c++) {
          const x = x0 + c * dx;
          if (!pointInRing(x, z, ring)) continue;
          const groundM = heights[r * columns + c] + datumM;
          totalCells++;
          if (groundM < minGroundM) minGroundM = groundM;
          if (groundM > maxGroundM) maxGroundM = groundM;
          const depth = waterElevationMslM - groundM;
          if (depth > 0) {
            floodedCells++;
            depthSum += depth;
            if (depth > maxDepthM) maxDepthM = depth;
          }
        }
      }

      const floodedPct = totalCells ? Number(((floodedCells / totalCells) * 100).toFixed(1)) : 0;
      const meanDepthM = floodedCells ? Number((depthSum / floodedCells).toFixed(2)) : 0;
      const roundedMaxDepthM = Number(maxDepthM.toFixed(2));
      const worstDepth = totalCells ? waterElevationMslM - minGroundM : -Infinity;
      const status = totalCells
        ? classifyAssetRisk(floodedCells > 0 ? maxDepthM : worstDepth, freeboardM)
        : 'dry';

      return {
        id: parcel.id,
        label: parcel.label ?? parcel.id,
        totalCells,
        floodedCells,
        floodedPct,
        meanDepthM,
        maxDepthM: roundedMaxDepthM,
        minGroundM: Number.isFinite(minGroundM) ? Number(minGroundM.toFixed(2)) : null,
        maxGroundM: Number.isFinite(maxGroundM) ? Number(maxGroundM.toFixed(2)) : null,
        status,
      };
    }),
  };
}
