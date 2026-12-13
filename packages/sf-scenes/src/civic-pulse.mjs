import { eventMeshName } from './mesh-names.mjs';

const pipelineColors = new Map([
  ['PL Filed', '#b977f4'],
  ['PL Approved', '#f56eab'],
  ['BP Filed', '#b977f4'],
  ['BP Approved', '#f56eab'],
  ['BP Issued', '#f2a333'],
  ['Construction', '#f2df45'],
]);

function markers({ features, source }, { projection }, prefix, dimensions) {
  return features.flatMap(({ geometry, properties }) => {
    const coords = geometry?.coordinates;
    const id = properties?.[source.id];
    if (geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length < 2
      || !coords.slice(0, 2).every(Number.isFinite) || !id) return [];
    const style = dimensions(properties);
    if (!style) return [];
    const { radius, sides, height, color, emission } = style;
    const [x, z] = projection.scene(projection.eastNorth(coords));
    const footprint = Array.from({ length: sides }, (_, i) => {
      const angle = i * Math.PI * 2 / sides;
      return [x + radius * Math.cos(angle), z - radius * Math.sin(angle)];
    });
    return [{
      name: eventMeshName(prefix, String(id).replace(/^row-/, '')),
      geometry: { primitive: 'extrude', footprint, height, base: 0 },
      center: [x, z], centerY: height / 2, terrainSolidAnchor: [x, z],
      color, emission: { strength: emission },
    }];
  });
}

export function buildPipelineColumns(dataset, frame) {
  return markers(dataset, frame, 'pipeline', ({ proposed_units, current_status }) => {
    const units = Number(proposed_units);
    if (!Number.isFinite(units) || units <= 0) return;
    return { radius: 10, sides: 6, height: 24 + 4 * Math.sqrt(units),
      color: pipelineColors.get(current_status) ?? '#e7e4f0', emission: 0.24 };
  });
}

export function build311Markers(dataset, frame) {
  return markers(dataset, frame, '311', () => ({
    radius: 5, sides: 4, height: 20, color: '#20ddff', emission: 0.55,
  }));
}
