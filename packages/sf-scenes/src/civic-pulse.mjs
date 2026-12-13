import { scanline } from './geometry.mjs';
import { eventMeshName } from './mesh-names.mjs';
import { geometryBounds } from './meshes.mjs';

const pipelineColors = new Map([
  ['PL Filed', '#b977f4'],
  ['PL Approved', '#f56eab'],
  ['BP Filed', '#b977f4'],
  ['BP Approved', '#f56eab'],
  ['BP Issued', '#f2a333'],
  ['Construction', '#f2df45'],
]);

export function buildPointMarkers({ features, source }, { projection }, buildings, prefix, dimensions) {
  const roofs = buildings.meshes.flatMap(({ geometry, foundation }) => {
    if (!foundation) return [];
    const { min, max } = geometryBounds(geometry);
    return [{ min, max, foundation, top: max[1] }];
  });
  return features.flatMap(({ geometry, properties }) => {
    const coords = geometry?.coordinates;
    const id = properties?.[source.id];
    if (geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length < 2
      || !coords.slice(0, 2).every(Number.isFinite) || !id) return [];
    const style = dimensions(properties);
    if (!style) return [];
    const { radius, sides, height, color, emission } = style;
    const [east, z] = projection.scene(projection.eastNorth(coords));
    const x = east + (style.offsetX ?? 0);
    const terrainRoofs = roofs.flatMap(({ min, max, foundation, top }) => (
      x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]
        && scanline(foundation.rings, z).some(([west, east]) => x >= west && x <= east)
        ? [{ foundation, top }] : []
    ));
    const base = terrainRoofs.length ? Math.max(...terrainRoofs.map(({ top }) => top)) : 0;
    const footprint = Array.from({ length: sides }, (_, i) => {
      const angle = i * Math.PI * 2 / sides;
      return [x + radius * Math.cos(angle), z - radius * Math.sin(angle)];
    });
    return [{
      name: eventMeshName(prefix, String(id).replace(/^row-/, '')),
      geometry: { primitive: 'extrude', footprint, height, base },
      center: [x, z], centerY: base + height / 2,
      ...(terrainRoofs.length ? { terrainRoofs } : { terrainSolidAnchor: [x, z] }),
      color, emission: typeof emission === 'number' ? { strength: emission } : emission,
    }];
  });
}

export function buildPipelineColumns(dataset, frame, buildings) {
  return buildPointMarkers(dataset, frame, buildings, 'pipeline', ({ proposed_units, current_status }) => {
    const units = Number(proposed_units);
    if (!Number.isFinite(units) || units <= 0) return;
    return { radius: 10, sides: 6, height: 24 + 4 * Math.sqrt(units),
      color: pipelineColors.get(current_status) ?? '#e7e4f0', emission: 0.24 };
  });
}

export function build311Markers(dataset, frame, buildings) {
  return buildPointMarkers(dataset, frame, buildings, '311', () => ({
    radius: 5, sides: 4, height: 20, color: '#20ddff', emission: 0.55,
  }));
}
