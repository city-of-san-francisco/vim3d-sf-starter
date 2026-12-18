import { toSceneFills, toSceneRibbons } from '@constructive-3d/geojson';
import { localProjection } from '../geometry.mjs';
import { clipSurfaceMesh, geometryBounds, surfaceMesh } from '../meshes.mjs';
import { mergedGeometry } from '../landmark-shapes.mjs';
import { classifyAssetRisk, resolveFloodScenario } from './scenarios.mjs';

const geoOrigin = ([lon, lat]) => ({ lat, lon, elevation: 0 });
const sceneBounds = ([minX, minN, maxX, maxN]) => [minX, -maxN, maxX, -minN];

const DEPTH_BAND_COLORS = {
  1: '#69b3d6',
  2: '#3f95c4',
  3: '#2677ad',
  4: '#1a5b91',
  5: '#144575',
  6: '#0f335c',
  7: '#0a2342',
};

const FEMA_ZONE_COLORS = {
  VE: '#123e6b',
  AE: '#256fa3',
  AO: '#4f99c7',
  X: '#89bcd9',
};

function projectPoint(projection, point) {
  return projection.scene(projection.eastNorth(point));
}

function quadMesh([minX, minZ, maxX, maxZ], elevationY) {
  return {
    primitive: 'mesh',
    positions: [
      minX, elevationY, minZ,
      maxX, elevationY, minZ,
      maxX, elevationY, maxZ,
      minX, elevationY, maxZ,
    ],
    indices: [0, 2, 1, 0, 3, 2],
  };
}

function boxGeometry(cx, cz, width, depth, baseY, height, yaw = 0) {
  const hw = width / 2;
  const hd = depth / 2;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const corners = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([lx, lz]) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos]);
  const topY = baseY + height;
  const positions = [
    ...corners.flatMap(([x, z]) => [x, baseY, z]),
    ...corners.flatMap(([x, z]) => [x, topY, z]),
  ];
  const indices = [
    // top
    4, 6, 5, 4, 7, 6,
    // bottom
    0, 1, 2, 0, 2, 3,
    // sides
    0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3,
    3, 7, 4, 3, 4, 0,
  ];
  return { primitive: 'mesh', positions, indices };
}

function cylinderGeometry(cx, cz, radius, baseY, height, sides = 16, domeHeight = 0) {
  const positions = [];
  const indices = [];
  const topY = baseY + height;
  for (let i = 0; i < sides; i++) {
    const theta = (2 * Math.PI * i) / sides;
    const x = cx + radius * Math.cos(theta);
    const z = cz + radius * Math.sin(theta);
    positions.push(x, baseY, z);
  }
  for (let i = 0; i < sides; i++) {
    const theta = (2 * Math.PI * i) / sides;
    const x = cx + radius * Math.cos(theta);
    const z = cz + radius * Math.sin(theta);
    positions.push(x, topY, z);
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    indices.push(i, sides + i, next, next, sides + i, sides + next);
  }
  const topCenter = positions.length / 3;
  positions.push(cx, topY + domeHeight, cz);
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    indices.push(sides + i, topCenter, sides + next);
  }
  return { primitive: 'mesh', positions, indices };
}

function ringGeometry(cx, cz, innerR, outerR, y, sides = 24) {
  const positions = [];
  const indices = [];
  for (let i = 0; i < sides; i++) {
    const theta = (2 * Math.PI * i) / sides;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    positions.push(cx + innerR * cos, y, cz + innerR * sin);
    positions.push(cx + outerR * cos, y, cz + outerR * sin);
  }
  for (let i = 0; i < sides; i++) {
    const a = i * 2;
    const b = ((i + 1) % sides) * 2;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { primitive: 'mesh', positions, indices };
}

function subdividePath(points, maxStepM = 16) {
  if (points.length < 2) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / maxStepM));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  return out;
}

function ribbonAlongPath(points, widthM, baseY, heightM = 0) {
  const parts = [];
  const half = widthM / 2;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const nx = (-dz / len) * half;
    const nz = (dx / len) * half;
    if (heightM <= 0) {
      parts.push({
        primitive: 'mesh',
        positions: [
          ax + nx, baseY, az + nz,
          bx + nx, baseY, bz + nz,
          bx - nx, baseY, bz - nz,
          ax - nx, baseY, az - nz,
        ],
        indices: [0, 1, 2, 0, 2, 3],
      });
    } else {
      const topY = baseY + heightM;
      parts.push({
        primitive: 'mesh',
        positions: [
          ax + nx, baseY, az + nz,
          bx + nx, baseY, bz + nz,
          bx - nx, baseY, bz - nz,
          ax - nx, baseY, az - nz,
          ax + nx, topY, az + nz,
          bx + nx, topY, bz + nz,
          bx - nx, topY, bz - nz,
          ax - nx, topY, az - nz,
        ],
        indices: [
          4, 5, 6, 4, 6, 7,
          0, 4, 5, 0, 5, 1,
          1, 5, 6, 1, 6, 2,
          2, 6, 7, 2, 7, 3,
          3, 7, 4, 3, 4, 0,
        ],
      });
    }
  }
  return parts.length ? mergedGeometry(parts) : null;
}

export const DEFAULT_DEPTH_BANDS = Object.freeze([
  { id: 'open-bay', minDepthM: 3.0, color: '#0b3554', liftM: 0 },
  { id: 'deep-surge', minDepthM: 1.5, color: '#145f8f', liftM: 0.04 },
  { id: 'moderate-overlap', minDepthM: 0.5, color: '#1e99bd', liftM: 0.08 },
  { id: 'shallow-overlap', minDepthM: 0.0, color: '#4ee0d6', liftM: 0.14 },
]);

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    const intersects = ((zi > z) !== (zj > z))
      && (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-12) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}

export function buildDepthBandedFloodMeshes(mesh, { datumM = 0, ground, shoreline = false, exaggeration = 1 }) {
  const { floodDepthSpec } = mesh;
  if (!floodDepthSpec || !ground) return [mesh];
  const { waterElevationMslM, box, polygon, bands = DEFAULT_DEPTH_BANDS, stepM = 24 } = floodDepthSpec;
  const sortedBands = [...bands].sort((a, b) => b.minDepthM - a.minDepthM);
  const buckets = sortedBands.map(band => ({ band, positions: [], indices: [] }));
  const refDatum = shoreline ? 0 : (datumM ?? 0);
  const waterY = (waterElevationMslM - refDatum) * exaggeration;
  const [minX, minZ, maxX, maxZ] = box;
  const cols = Math.max(1, Math.ceil((maxX - minX) / stepM));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / stepM));
  const dx = (maxX - minX) / cols;
  const dz = (maxZ - minZ) / rows;

  for (let r = 0; r < rows; r++) {
    const z0 = minZ + r * dz;
    const z1 = z0 + dz;
    const cz = (z0 + z1) / 2;
    for (let c = 0; c < cols; c++) {
      const x0 = minX + c * dx;
      const x1 = x0 + dx;
      const cx = (x0 + x1) / 2;
      if (polygon && !(
        pointInRing(x0, z0, polygon)
        && pointInRing(x1, z0, polygon)
        && pointInRing(x1, z1, polygon)
        && pointInRing(x0, z1, polygon)
      )) continue;
      const groundY = ground.sampleHeight(cx, cz);
      if (groundY == null) continue;
      const depthM = (waterY - groundY) / (exaggeration || 1);
      if (depthM <= 0) continue;
      const bucket = buckets.find(({ band }) => depthM >= band.minDepthM) ?? buckets[buckets.length - 1];
      const y = waterY + (bucket.band.liftM ?? 0);
      const base = bucket.positions.length / 3;
      bucket.positions.push(
        x0, y, z0,
        x1, y, z0,
        x1, y, z1,
        x0, y, z1,
      );
      bucket.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  const out = [];
  for (const { band, positions, indices } of buckets) {
    if (!indices.length) continue;
    const { floodDepthSpec: _ignored, absoluteElevationM: _abs, ...rest } = mesh;
    out.push({
      ...rest,
      name: `${mesh.name}-${band.id}`,
      color: band.color,
      geometry: { primitive: 'mesh', positions, indices },
    });
  }
  return out.length ? out : [];
}

export function buildFloodSurface(frame, options = {}) {
  const scenario = resolveFloodScenario(options);
  const projection = localProjection(frame.origin);
  const name = options.name ?? `flood-surface-${scenario.id}`;
  const color = options.color ?? scenario.waterColor;
  let box = sceneBounds(frame.bounds);
  let ring = null;
  let geometry;

  // Keep flat/offline water planes distinct per scenario while staying below flat overlay markers (0.85 m+).
  const flatElevationY = Number((0.15 + Math.max(0, scenario.waterLevelM) * 0.12).toFixed(2));
  if (Array.isArray(options.polygon) && options.polygon.length >= 3) {
    ring = options.polygon.map(pt => projectPoint(projection, pt));
    geometry = surfaceMesh([ring], flatElevationY);
    const xs = ring.map(p => p[0]);
    const zs = ring.map(p => p[1]);
    box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  } else {
    if (Array.isArray(options.waterBounds) && options.waterBounds.length === 4) {
      const [w, s, e, n] = options.waterBounds;
      const sw = projectPoint(projection, [w, s]);
      const ne = projectPoint(projection, [e, n]);
      box = [Math.min(sw[0], ne[0]), Math.min(sw[1], ne[1]), Math.max(sw[0], ne[0]), Math.max(sw[1], ne[1])];
    }
    geometry = quadMesh(box, flatElevationY);
  }

  const floodDepthSpec = options.depthBands
    ? {
        waterElevationMslM: scenario.waterElevationMslM,
        box,
        polygon: ring,
        bands: Array.isArray(options.depthBands) ? options.depthBands : DEFAULT_DEPTH_BANDS,
        stepM: options.gridStepM ?? 24,
      }
    : undefined;

  return [{
    name,
    geometry,
    color,
    roughness: options.roughness ?? 0.16,
    metalness: options.metalness ?? 0.06,
    surfaceSpecular: options.surfaceSpecular ?? [0.62, 0.78, 0.88],
    shininess: options.shininess ?? 84,
    absoluteElevationM: scenario.waterElevationMslM,
    geometryElevationM: flatElevationY,
    floodScenario: scenario.id,
    ...(floodDepthSpec ? { floodDepthSpec } : {}),
  }];
}

function zoneColorForFeature(properties, fallbackColor) {
  if (properties?.gridcode != null && DEPTH_BAND_COLORS[Number(properties.gridcode)]) {
    return DEPTH_BAND_COLORS[Number(properties.gridcode)];
  }
  if (properties?.fld_zone && FEMA_ZONE_COLORS[String(properties.fld_zone).toUpperCase()]) {
    return FEMA_ZONE_COLORS[String(properties.fld_zone).toUpperCase()];
  }
  return fallbackColor;
}

export function buildFloodZones(dataset, frame, options = {}) {
  const box = sceneBounds(frame.bounds);
  const scenario = resolveFloodScenario(options.scenario ?? 'slr-66-storm');
  const fallbackColor = options.color ?? scenario.zoneColor;
  const liftM = options.liftM ?? 0.42;
  const prefix = options.prefix ?? 'flood-zone';
  const meshes = [];

  for (const [index, feature] of (dataset.features ?? []).entries()) {
    if (!feature?.geometry) continue;
    const { type } = feature.geometry;
    if (type !== 'Polygon' && type !== 'MultiPolygon') continue;
    const id = String(feature.properties?.[dataset.source.id] ?? index).toLowerCase().replace(/[^a-z0-9.]+/g, '-');
    const color = options.color ? fallbackColor : zoneColorForFeature(feature.properties, fallbackColor);
    const fills = toSceneFills(feature, geoOrigin(frame.origin));
    for (const [partIdx, fill] of fills.entries()) {
      const clipped = clipSurfaceMesh(fill.geometry, liftM, box);
      if (!clipped) continue;
      const boundsMeters = geometryBounds(clipped);
      meshes.push({
        name: fills.length === 1 ? `${prefix}-${id}` : `${prefix}-${id}-p${partIdx + 1}`,
        geometry: clipped,
        color,
        roughness: 0.25,
        terrainOffset: liftM,
        boundsMeters,
        feature: { source: dataset.id, index },
      });
    }
  }
  return meshes;
}

export function buildFloodLine(dataset, frame, options = {}) {
  const box = sceneBounds(frame.bounds);
  const color = options.color ?? '#f28c28';
  const widthM = options.widthM ?? 7;
  const liftM = options.liftM ?? 0.9;
  const prefix = options.prefix ?? 'flood-line';
  const meshes = [];

  for (const [index, feature] of (dataset.features ?? []).entries()) {
    if (!feature?.geometry) continue;
    const id = String(feature.properties?.[dataset.source.id] ?? index).toLowerCase().replace(/[^a-z0-9.]+/g, '-');
    const ribbons = toSceneRibbons(
      { ...feature, properties: { ...feature.properties, width: widthM } },
      geoOrigin(frame.origin),
      { widthProperty: 'width' },
    );
    for (const [partIdx, ribbon] of ribbons.entries()) {
      const clipped = clipSurfaceMesh(ribbon.geometry, liftM, box);
      if (!clipped) continue;
      meshes.push({
        name: ribbons.length === 1 ? `${prefix}-${id}` : `${prefix}-${id}-p${partIdx + 1}`,
        geometry: clipped,
        color,
        terrainOffset: liftM,
        feature: { source: dataset.id, index },
      });
    }
  }
  return meshes;
}

export function buildSeawallAlignment(frame, options = {}) {
  const {
    alignment = [],
    mode = 'proposed',
    widthM = 8,
    heightM = 4.2,
    dashLengthM = 45,
    gapLengthM = 28,
    name = 'seawall',
  } = options;

  if (mode !== 'proposed' && mode !== 'built') {
    throw new Error(`Invalid seawall mode: ${mode}`);
  }
  if (!Array.isArray(alignment) || alignment.length < 2) {
    throw new Error('geo:seawall-alignment requires an alignment with at least 2 [lon, lat] points');
  }

  const projection = localProjection(frame.origin);
  const points = alignment.map(pt => projectPoint(projection, pt));

  if (mode === 'built') {
    const densePoints = subdividePath(points, options.segmentLengthM ?? 16);
    const body = ribbonAlongPath(densePoints, widthM, -2.5, heightM + 2.5);
    const crest = ribbonAlongPath(densePoints, widthM * 0.55, heightM, 0.45);
    const meshes = [];
    if (body) {
      meshes.push({
        name: `${name}-barrier`,
        geometry: body,
        color: options.color ?? '#8b9094',
        material: options.material ?? 'sidewalk',
        roughness: 0.85,
        terrainVertexGrade: true,
      });
    }
    if (crest) {
      meshes.push({
        name: `${name}-crest`,
        geometry: crest,
        color: options.crestColor ?? '#d5d9dc',
        roughness: 0.72,
        terrainVertexGrade: true,
      });
    }
    return meshes;
  }

  // Unbuilt / proposed seawall alignment: dashed warning markers along the shoreline
  const dashGeometries = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const dist = Math.hypot(bx - ax, bz - az);
    if (dist < 1) continue;
    let cursor = 0;
    while (cursor < dist) {
      const start = cursor / dist;
      const end = Math.min(dist, cursor + dashLengthM) / dist;
      const p0 = [ax + (bx - ax) * start, az + (bz - az) * start];
      const p1 = [ax + (bx - ax) * end, az + (bz - az) * end];
      const seg = ribbonAlongPath([p0, p1], widthM, 0.85, 0);
      if (seg) dashGeometries.push(seg);
      cursor += dashLengthM + gapLengthM;
    }
  }
  if (!dashGeometries.length) return [];
  return [{
    name: `${name}-unbuilt-alignment`,
    geometry: mergedGeometry(dashGeometries),
    color: options.color ?? '#e85d26',
    ambient: '#9e3811',
    terrainOffset: 1.05,
  }];
}

const RISK_COLORS = {
  submerged: '#d93829',
  inundated: '#e67e22',
  threatened: '#f0b429',
  dry: '#3b9c6e',
};

export function resolveInfrastructureRisk(mesh, { datumM = 0, ground, shoreline = false, exaggeration = 1, sceneWaterElevationMslM = null }) {
  const { floodRiskSpec } = mesh;
  if (!floodRiskSpec || !ground) return mesh;
  const { waterElevationMslM: specWater, anchor, freeboardM = 0.5, hideWhenDry = false } = floodRiskSpec;
  const waterElevationMslM = specWater === 'auto' ? sceneWaterElevationMslM : specWater;
  if (!Number.isFinite(waterElevationMslM)) return mesh;
  const groundY = ground.sampleHeight(...anchor);
  if (groundY == null) return mesh;
  const refDatum = shoreline ? 0 : (datumM ?? 0);
  const absGroundM = groundY / (exaggeration || 1) + refDatum;
  const status = classifyAssetRisk(waterElevationMslM - absGroundM, freeboardM);
  if (hideWhenDry && status === 'dry') return null;
  const riskColor = RISK_COLORS[status] ?? RISK_COLORS.inundated;
  const { floodRiskSpec: _ignored, ...rest } = mesh;
  return { ...rest, color: riskColor, ambient: riskColor };
}

export function buildCriticalInfrastructure(frame, options = {}) {
  const { facilities = [], corridors = [], showRiskRings = true, scenario: scenarioInput } = options;
  const isAutoScenario = scenarioInput === 'auto';
  const resolvedScenario = scenarioInput && !isAutoScenario ? resolveFloodScenario(scenarioInput) : null;
  const projection = localProjection(frame.origin);
  const meshes = [];

  for (const facility of facilities) {
    const {
      id,
      kind = 'plant-hall',
      coordinates,
      widthM = 48,
      depthM = 34,
      heightM = 12,
      radiusM = 20,
      yaw = 0,
      color,
      risk = 'inundated',
      freeboardM = 0.5,
    } = facility;
    const [cx, cz] = projectPoint(projection, coordinates);
    const riskColor = RISK_COLORS[risk] ?? RISK_COLORS.inundated;
    const riskSpec = (isAutoScenario || resolvedScenario)
      ? { waterElevationMslM: isAutoScenario ? 'auto' : resolvedScenario.waterElevationMslM, anchor: [cx, cz], freeboardM, hideWhenDry: false }
      : undefined;

    if (kind === 'clarifier') {
      const rim = cylinderGeometry(cx, cz, radiusM, 0, heightM, 20, 0);
      const pool = cylinderGeometry(cx, cz, radiusM * 0.86, 0, heightM + 0.2, 20, 0);
      meshes.push(
        {
          name: `infra-${id}-rim`,
          geometry: rim,
          color: color ?? '#b9bec2',
          roughness: 0.82,
          terrainSolidAnchor: [cx, cz],
        },
        {
          name: `infra-${id}-basin`,
          geometry: pool,
          color: '#2e8899',
          roughness: 0.22,
          terrainSolidAnchor: [cx, cz],
        },
      );
    } else if (kind === 'digester') {
      const tank = cylinderGeometry(cx, cz, radiusM, 0, heightM, 20, radiusM * 0.32);
      meshes.push({
        name: `infra-${id}-digester`,
        geometry: tank,
        color: color ?? '#d4d9dd',
        roughness: 0.65,
        terrainSolidAnchor: [cx, cz],
      });
    } else if (kind === 'pump-station') {
      const station = boxGeometry(cx, cz, widthM, depthM, 0, heightM, yaw);
      const beacon = boxGeometry(cx, cz, widthM * 0.5, depthM * 0.5, heightM, 2.2, yaw);
      meshes.push(
        {
          name: `infra-${id}-station`,
          geometry: station,
          color: color ?? '#c9b89e',
          roughness: 0.78,
          terrainSolidAnchor: [cx, cz],
        },
        {
          name: `infra-${id}-status`,
          geometry: beacon,
          color: riskColor,
          ambient: riskColor,
          terrainSolidAnchor: [cx, cz],
          ...(riskSpec ? { floodRiskSpec: riskSpec } : {}),
        },
      );
    } else {
      const hall = boxGeometry(cx, cz, widthM, depthM, 0, heightM, yaw);
      const roofTrim = boxGeometry(cx, cz, widthM * 0.92, depthM * 0.18, heightM, 1.8, yaw);
      meshes.push(
        {
          name: `infra-${id}-hall`,
          geometry: hall,
          color: color ?? '#c2c8cc',
          roughness: 0.75,
          terrainSolidAnchor: [cx, cz],
        },
        {
          name: `infra-${id}-trim`,
          geometry: roofTrim,
          color: riskColor,
          ambient: riskColor,
          terrainSolidAnchor: [cx, cz],
          ...(riskSpec ? { floodRiskSpec: riskSpec } : {}),
        },
      );
    }

    if (showRiskRings && (isAutoScenario || resolvedScenario || risk !== 'dry')) {
      const ringR = kind === 'clarifier' || kind === 'digester'
        ? radiusM + 6
        : Math.hypot(widthM, depthM) / 2 + 5;
      meshes.push({
        name: `infra-${id}-risk-ring`,
        geometry: ringGeometry(cx, cz, ringR, ringR + 4.5, 1.1, 24),
        color: riskColor,
        ambient: riskColor,
        terrainOffset: 1.15,
        ...(riskSpec ? { floodRiskSpec: { ...riskSpec, hideWhenDry: true } } : {}),
      });
    }
  }

  for (const corridor of corridors) {
    const { id, coordinates, widthM = 9, color = '#b548a8', elevationOffsetM = 0.85 } = corridor;
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
    const pts = coordinates.map(pt => projectPoint(projection, pt));
    const ribbon = ribbonAlongPath(pts, widthM, elevationOffsetM, 0);
    if (!ribbon) continue;
    meshes.push({
      name: `infra-corridor-${id}`,
      geometry: ribbon,
      color,
      ambient: color,
      terrainOffset: elevationOffsetM,
    });
  }

  return meshes;
}
