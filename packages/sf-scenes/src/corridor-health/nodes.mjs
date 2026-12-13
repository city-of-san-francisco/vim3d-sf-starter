import { businessStatus, corridorVitality, latestScoredInspections, sectorColors } from '@sf-starter/corridor-health';
import { localProjection, scanline } from '../geometry.mjs';
import { eventMeshName } from '../mesh-names.mjs';
import { geometryBounds, surfaceMesh } from '../meshes.mjs';

const TAU = Math.PI * 2;

function circle([x, z], radius, sides = 16) {
  return Array.from({ length: sides }, (_, i) => {
    const angle = i * TAU / sides;
    return [x + radius * Math.cos(angle), z - radius * Math.sin(angle)];
  });
}

function roofPlacement(buildings) {
  const roofs = buildings.meshes.flatMap(({ geometry, foundation }) => {
    if (!foundation) return [];
    const { min, max } = geometryBounds(geometry);
    return [{ min, max, foundation, top: max[1] }];
  });
  return ([x, z]) => {
    const terrainRoofs = roofs.filter(({ min, max, foundation }) =>
      x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]
      && scanline(foundation.rings, z).some(([west, east]) => x >= west && x <= east));
    return terrainRoofs.length
      ? { base: Math.max(...terrainRoofs.map(({ top }) => top)), placement: { terrainRoofs } }
      : { base: 0, placement: { terrainSolidAnchor: [x, z] } };
  };
}

function locatedRows(dataset, origin) {
  const projection = localProjection(origin);
  return dataset.features.flatMap(({ geometry, properties }) => {
    if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates) || !geometry.coordinates.slice(0, 2).every(Number.isFinite)
      || geometry.coordinates.length < 2 || !properties?.[dataset.source.id]) return [];
    return [{ ...properties, point: projection.scene(projection.eastNorth(geometry.coordinates)) }];
  });
}

function prism(name, center, footprint, base, height, color, placement, strength) {
  return {
    name, center, centerY: base + height / 2, color, emission: { strength },
    geometry: { primitive: 'extrude', footprint, base, height }, ...placement,
  };
}

export function buildInspectionBeacons(dataset, buildings, { origin }) {
  const seat = roofPlacement(buildings);
  return latestScoredInspections(locatedRows(dataset, origin)).flatMap(({ row, score, tier, risk }) => {
    const center = row.point;
    const { base, placement } = seat(center);
    const name = eventMeshName('historical-inspection', row.business_id);
    const height = 16 + 0.26 * score;
    const y = base + height;
    const meshes = [
      prism(name, center, circle(center, 2.1, 6), base + 0.15, height, tier.color, placement, 0.4),
      prism(`${name}--crown`, center, circle(center, 3.7, 6), y, 2, tier.color, placement, 0.6),
    ];
    if (risk === 'high') {
      meshes.push({
        name: `${name}--high-risk-ring`, center, centerY: y - 4, color: '#ff5f80', emission: { strength: 0.7 },
        geometry: surfaceMesh([circle(center, 6.6), circle(center, 5.1)], y - 4), ...placement,
      });
    }
    return meshes;
  });
}

export function buildBusinessStacks(dataset, buildings, { origin }) {
  const seat = roofPlacement(buildings);
  const segments = new Map();
  for (const row of locatedRows(dataset, origin)) {
    const segment = Math.floor(row.point[1] / 95);
    if (!segments.has(segment)) segments.set(segment, []);
    segments.get(segment).push(row);
  }
  return [...segments].flatMap(([segment, rows]) => {
    const { active, index, sectors } = corridorVitality(rows);
    if (!active) return [];
    const points = rows.filter(row => ['active', 'recently-opened'].includes(businessStatus(row)))
      .map(row => row.point).sort((a, b) => a[1] - b[1]);
    const [x, z] = points[Math.floor(points.length / 2)];
    const center = [x - 24, z];
    const { base, placement } = seat(center);
    const name = `business-vitality-${segment < 0 ? 'north' : 'south'}-${Math.abs(segment)}`;
    const radius = 6.2;
    const footprint = circle(center, radius, 8);
    const podium = prism(`${name}--podium`, center, circle(center, radius + 1.5, 8), base, 3, '#20344b', placement, 0.18);
    const meshes = [podium];
    const scale = 3.5 * Math.sqrt(Math.max(1, index));
    let top = base + 3;
    for (const [sector, color] of Object.entries(sectorColors)) {
      if (!sectors[sector]) continue;
      const height = Math.max(0.8, sectors[sector] / active * scale);
      meshes.push(prism(`${name}--${sector}`, center, footprint, top, height, color, placement, 0.38));
      top += height + 0.65;
    }
    return meshes;
  });
}

export const corridorHealthLayers = Object.fromEntries(Object.entries({
  'geo:inspection-beacons': buildInspectionBeacons,
  'geo:business-vitality': buildBusinessStacks,
}).map(([type, build]) => [type, {
  inputs: [{ name: 'dataset', type: 'geojson' }, { name: 'buildings', type: 'map-layer' }],
  render({ dataset, buildings }, settings) {
    return { meshes: build(dataset, buildings, settings), sources: [dataset.id] };
  },
}]));
