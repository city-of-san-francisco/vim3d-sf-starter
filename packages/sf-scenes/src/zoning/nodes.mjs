import {
  createHeightLookup, featureCentroid, HEADROOM_CLASSES, heightLimitColor, parseHeightBulk, roofHeadroom, zoningColor,
} from '@sf-starter/zoning';
import { clipRing, extent, localProjection } from '../geometry.mjs';
import { buildLayers } from '../layers.mjs';
import { slug } from '../mesh-names.mjs';
import { footprintWalls, geometryBounds, openRing, surfaceMesh } from '../meshes.mjs';
import { groundTopM } from '../surface.mjs';

const datasetPort = { name: 'dataset', type: 'geojson' };
const limitsPort = { name: 'limits', type: 'geojson' };

function frameFromSettings({ origin, bbox: [west, south, east, north] }) {
  const projection = localProjection(origin);
  const [minE, minN, maxE, maxN] = extent([[west, south], [west, north], [east, south], [east, north]]
    .map(projection.eastNorth));
  return { origin, projection, bounds: [minE, minN, maxE, maxN], sceneBox: [minE, -maxN, maxE, -minN] };
}

function polygonsOf(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

// Scene-space rings of each polygon part, clipped to the district; holes that fall outside are dropped.
export function sceneRings(feature, { projection, sceneBox }) {
  return polygonsOf(feature?.geometry).flatMap(polygon => {
    const rings = polygon.map(ring => openRing(clipRing(openRing(ring.map(point =>
      projection.scene(projection.eastNorth(point)))), sceneBox)));
    return rings[0].length >= 3 ? [[rings[0], ...rings.slice(1).filter(ring => ring.length >= 3)]] : [];
  });
}

function featureId(dataset, feature, index) {
  return slug(feature.id ?? feature.properties?.[dataset.source?.id] ?? index) || String(index);
}

function triangulated(rings, y) {
  try {
    return surfaceMesh(rings, y);
  } catch {
    return null;
  }
}

export function buildZoningDistricts(dataset, frame, options = {}) {
  const { liftM = 0.6, prefix = 'zoning', spread, opacity, roughness = 0.9 } = options;
  const meshes = [];
  for (const [index, feature] of (dataset.features ?? []).entries()) {
    const parts = sceneRings(feature, frame);
    const color = zoningColor(feature.properties, { spread });
    const stem = `${prefix}-${slug(feature.properties?.zoning_sim) || 'district'}-${featureId(dataset, feature, index)}`;
    for (const [i, rings] of parts.entries()) {
      const geometry = triangulated(rings, liftM);
      if (!geometry) continue;
      meshes.push({
        name: parts.length > 1 ? `${stem}.p${i + 1}` : stem,
        geometry, color, ambient: color, roughness, terrainOffset: liftM,
        boundsMeters: geometryBounds(geometry),
        feature: { source: dataset.id, index },
        ...(opacity !== undefined && { opacity }),
      });
    }
  }
  return meshes;
}

export function buildHeightEnvelopes(dataset, frame, options = {}) {
  const { prefix = 'height-limit', wallOpacity = 0.12, capOpacity = 0.45, baseM = 0.3, colorRange, maxHeightFt } = options;
  const meshes = [];
  for (const [index, feature] of (dataset.features ?? []).entries()) {
    const limit = parseHeightBulk(feature.properties);
    if (limit.heightM === null || (maxHeightFt !== undefined && limit.heightFt > maxHeightFt)) continue;
    const color = heightLimitColor(limit.heightFt, colorRange);
    const stem = `${prefix}-${slug(limit.label) || limit.heightFt}-${featureId(dataset, feature, index)}`;
    const parts = sceneRings(feature, frame);
    for (const [i, rings] of parts.entries()) {
      const cap = triangulated(rings, groundTopM + limit.heightM);
      if (!cap) continue;
      const name = parts.length > 1 ? `${stem}.p${i + 1}` : stem;
      const common = { color, ambient: color, roughness: 0.4, feature: { source: dataset.id, index },
        heightLimit: { label: limit.label, heightFt: limit.heightFt, bulk: limit.bulk } };
      const envelope = { rings, topM: limit.heightM, bottomM: baseM };
      meshes.push(
        { ...common, name: `${name}--cap`, geometry: cap, opacity: capOpacity, boundsMeters: geometryBounds(cap),
          terrainEnvelope: { ...envelope, part: 'cap' } },
        { ...common, name: `${name}--walls`, geometry: footprintWalls(rings, groundTopM, limit.heightM),
          opacity: wallOpacity, terrainEnvelope: { ...envelope, part: 'walls' } },
      );
    }
  }
  return meshes;
}

// Splits footprints by how their LiDAR roof compares with the height district under their centroid.
export function classifyHeadroom(buildings, limits, options = {}) {
  const lookup = createHeightLookup(limits?.features ?? []);
  const heightField = buildings.source?.height ?? 'hgt_median_m';
  const groups = Object.fromEntries(Object.keys(HEADROOM_CLASSES).map(kind => [kind, []]));
  for (const feature of buildings.features ?? []) {
    const limit = lookup(featureCentroid(feature?.geometry));
    const { kind } = roofHeadroom(Number(feature?.properties?.[heightField]), limit, options);
    groups[kind].push(feature);
  }
  return groups;
}

export function buildHeightHeadroom(buildings, limits, settings, materials, options = {}) {
  const { projection, bounds } = frameFromSettings(settings);
  const { colors = {}, fallbackHeightM = 8, prefix = 'headroom', ...thresholds } = options;
  const groups = classifyHeadroom(buildings, limits, thresholds);
  const layers = Object.entries(groups).filter(([, features]) => features.length).map(([kind, features]) => ({
    ...buildings, features,
    layer: { kind: 'buildings', source: buildings.id, color: colors[kind] ?? HEADROOM_CLASSES[kind].color,
      fallbackHeightM, meshNamePrefix: `${prefix}-${kind}` },
  }));
  return buildLayers({ heightScale: 1, ...settings }, projection, bounds, layers, materials, undefined, { ground: false });
}

export const zoningLayers = {
  'geo:zoning-districts': {
    inputs: [datasetPort],
    render({ dataset }, settings) {
      if (!dataset) throw new Error('geo:zoning-districts requires a dataset input');
      return { meshes: buildZoningDistricts(dataset, frameFromSettings(settings), settings.options), sources: [dataset.id] };
    },
  },
  'geo:height-envelopes': {
    inputs: [datasetPort],
    render({ dataset }, settings) {
      if (!dataset) throw new Error('geo:height-envelopes requires a dataset input');
      return { meshes: buildHeightEnvelopes(dataset, frameFromSettings(settings), settings.options), sources: [dataset.id] };
    },
  },
  'geo:height-headroom': {
    inputs: [datasetPort, limitsPort],
    render({ dataset, limits }, settings, materials) {
      if (!dataset || !limits) throw new Error('geo:height-headroom requires dataset and limits inputs');
      return { meshes: buildHeightHeadroom(dataset, limits, settings, materials, settings.options),
        sources: [dataset.id, limits.id] };
    },
  },
};
