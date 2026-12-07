const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function ring(points) {
  return Array.isArray(points) && points.length >= 4
    && points.every(point => Array.isArray(point) && point.length === 2
      && point.every((value, axis) => Number.isFinite(value) && Math.abs(value) <= (axis === 0 ? 180 : 90)))
    && points[0].every((value, axis) => value === points.at(-1)[axis]);
}

// Authored patches of one kind of ground (a lawn, sand, brick paving), each a GeoJSON polygon's rings.
export function groundCoverFeatures(dataset, cover, patches) {
  if (![dataset, cover].every(id => typeof id === 'string' && idPattern.test(id))
    || !Array.isArray(patches) || !patches.length) {
    throw new Error('Ground cover requires a dataset ID, a cover name and patches');
  }
  return patches.map((coordinates, patch) => {
    if (!Array.isArray(coordinates) || !coordinates.length || !coordinates.every(ring)) {
      throw new Error(`Invalid ground cover patch ${patch + 1} in ${dataset}`);
    }
    return {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates },
      properties: { id: `${dataset}.p${patch + 1}`, cover },
    };
  });
}
