import { scanline } from './geometry.mjs';
import { eventMeshName } from './mesh-names.mjs';
import { geometryBounds } from './meshes.mjs';

export function buildPointColumns({ features, source }, { projection }, buildings, prefix, dimensions) {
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
    const mesh = {
      name: eventMeshName(prefix, String(id).replace(/^row-/, '')),
      geometry: { primitive: 'extrude', footprint, height, base },
      center: [x, z], centerY: base + height / 2,
      ...(terrainRoofs.length ? { terrainRoofs } : { terrainSolidAnchor: [x, z] }),
      color, emission: typeof emission === 'number' ? { strength: emission } : emission,
    };
    if (!style.pedestal) return [mesh];
    const { width, height: pedestalHeight } = style.pedestal;
    return [mesh, {
      ...mesh, name: `${mesh.name}--base`, emission: { strength: 0.8 },
      geometry: { ...mesh.geometry, height: pedestalHeight,
        footprint: footprint.map(([px, pz]) => [x + (px - x) * width, z + (pz - z) * width]) },
    }];
  });
}
