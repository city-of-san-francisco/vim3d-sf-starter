import { toSceneFills } from '@constructive-3d/geojson';
import { buildLayers } from '../layers.mjs';
import { clipSurfaceMesh } from '../meshes.mjs';
import { sources } from '../sources.mjs';
import { parkTopM, roadTopM } from '../surface.mjs';

export const colors = {
  zone: '#dd974d', complete: '#34d8b0', noncompliant: '#fa565b',
  added: '#a899ff', other: '#f5e3a6', context: '#8596a1',
};

const parcelKey = value => String(value ?? '').trim().toUpperCase();
const sortOrder = { complete: 0, other: 1, added: 2, noncompliant: 3 };
const flatZoneY = Math.max(roadTopM, parkTopM) + 0.12;

export function retrofitStatus(status) {
  switch (String(status ?? '').trim().toLowerCase()) {
    case 'work complete, cfc issued': return 'complete';
    case 'non-compliant': return 'noncompliant';
    case 'newly added': return 'added';
    default: return 'other';
  }
}

export function groupRetrofits(buildings, stories) {
  const statuses = new Map();
  for (const { properties } of stories) {
    const parcel = parcelKey(properties?.parcel_number);
    if (!parcel) continue;
    const status = retrofitStatus(properties?.status);
    const current = statuses.get(parcel);
    if (!current || sortOrder[status] > sortOrder[current]) statuses.set(parcel, status);
  }
  const groups = { context: [], complete: [], noncompliant: [], added: [], other: [] };
  for (const building of buildings) {
    const parcel = parcelKey(building.properties?.mblr).replace(/^SF/, '');
    groups[statuses.get(parcel) ?? 'context'].push(building);
  }
  return groups;
}

export function buildRetrofitMeshes(config, { projection, bounds }, buildings, stories) {
  const source = 'building-footprints';
  const layers = Object.entries(groupRetrofits(buildings, stories)).map(([status, features]) => ({
    id: source, source: sources[source], features,
    layer: { kind: 'buildings', source, color: colors[status], fallbackHeightM: 8, meshNamePrefix: `bldg-${status}` },
  }));
  return buildLayers(config, projection, bounds, layers, {}, undefined, { ground: false });
}

export function buildLiquefactionMeshes(features, { origin: [lon, lat], bounds: [west, south, east, north] }) {
  const meshes = [];
  for (const [i, feature] of features.entries()) {
    if (!['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) continue;
    for (const [part, fill] of toSceneFills(feature, { lon, lat, elevation: 0 }).entries()) {
      const geometry = clipSurfaceMesh(fill.geometry, flatZoneY, [west, -north, east, -south]);
      if (geometry) meshes.push({
        name: `liquefaction-${feature.properties?.OBJECTID ?? i}-${part + 1}`,
        geometry, color: colors.zone, opacity: 0.67, roughness: 1, terrainOffset: 0.32,
      });
    }
  }
  return meshes;
}
