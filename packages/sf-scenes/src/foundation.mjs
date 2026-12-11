import { geometryBounds, surfaceMesh } from './meshes.mjs';

/** Raises or lowers a mesh by `dy`, whatever form its geometry takes. */
export function shiftMesh(mesh, dy) {
  if (!mesh.geometry) return { ...mesh, base: mesh.base + dy };
  const { geometry } = mesh;
  if (geometry.inputs) return { ...mesh, geometryOffsetY: (mesh.geometryOffsetY ?? 0) + dy };
  if (geometry.primitive === 'extrude' || geometry.primitive === 'stack') {
    return { ...mesh, geometry: { ...geometry, base: geometry.base + dy } };
  }
  if (geometry.positions) return { ...mesh,
    ...(mesh.animation && { animationOffsetY: (mesh.animationOffsetY ?? 0) + dy }),
    geometry: { ...geometry,
    positions: geometry.positions.map((value, i) => i % 3 === 1 ? value + dy : value),
  } };
  if (geometry.vertices) return { ...mesh, geometry: { ...geometry,
    vertices: geometry.vertices.map(([x, y, z]) => [x, y + dy, z]),
  } };
  return mesh;
}

/**
 * Lowest ground under a building's foundation rings (holes excluded), so every
 * part of one building is seated by the same amount.
 */
export function foundationHeight(ground, rings) {
  if (rings.length === 1) return ground.footprintBase(rings[0]);
  const { positions, indices } = surfaceMesh(rings, 0);
  let minimum = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3).map(index => [positions[index * 3], positions[index * 3 + 2]]);
    minimum = Math.min(minimum, ground.footprintBase(triangle) ?? Infinity);
  }
  return Number.isFinite(minimum) ? minimum : null;
}

/**
 * Highest ground along a street frontage edge, sampled every 25 cm, or null off
 * the terrain. On a street that climbs along the block this is the uphill end.
 */
export function frontageGrade(ground, [[ax, az], [bx, bz]]) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
  let maximum = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const height = ground.sampleHeight(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps);
    if (Number.isFinite(height)) maximum = Math.max(maximum, height);
  }
  return Number.isFinite(maximum) ? maximum : null;
}

/**
 * Height to seat a building at. A foundation with a street `frontage` edge sits
 * at the highest ground along that edge, so its stoop and lower storey stay above
 * the sidewalk wherever the street slopes; any other foundation sits at the
 * lowest ground under it. `lowest` is where the plinth under a frontage-seated
 * building has to reach.
 */
export function seatFoundation(ground, foundation) {
  const lowest = foundationHeight(ground, foundation.plinth?.footprint ? [foundation.plinth.footprint] : foundation.rings);
  if (lowest === null || !foundation.frontage) return { height: lowest, lowest };
  return { height: Math.max(lowest, frontageGrade(ground, foundation.frontage) ?? lowest), lowest };
}

/**
 * The masonry plinth that fills the drop from a frontage-seated building down to
 * the lowest ground under it (and under `plinth.footprint`, when the plinth also
 * carries the stoops), or null when the building already sits on the ground.
 */
export function plinthMesh(foundation, { height, lowest }) {
  if (!foundation.plinth || height === null || height - lowest < 0.01) return null;
  const { footprint = foundation.rings[0], ...plinth } = foundation.plinth;
  const geometry = { primitive: 'extrude', footprint, base: lowest, height: height - lowest };
  const boundsMeters = geometryBounds(geometry);
  const [x, centerY, z] = boundsMeters.min.map((n, i) => (n + boundsMeters.max[i]) / 2);
  return { ...plinth, geometry, center: [x, z], centerY, boundsMeters };
}
