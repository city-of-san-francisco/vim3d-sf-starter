function coordinate(point) {
  return Array.isArray(point) && point.length === 2
    && point.every((value, axis) => Number.isFinite(value) && Math.abs(value) <= (axis === 0 ? 180 : 90));
}

export function plantingFeatures(dataset, species, rows) {
  if (typeof dataset !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(dataset)
    || typeof species !== 'string' || !species || !Array.isArray(rows) || !rows.length) {
    throw new Error('Planting rows require a dataset ID, species and rows');
  }
  return rows.flatMap(({ start, end, slots, omit = [] }, row) => {
    if (!coordinate(start) || !coordinate(end) || !Number.isSafeInteger(slots) || slots < 2
      || !Array.isArray(omit) || omit.some(slot => !Number.isSafeInteger(slot) || slot < 0 || slot >= slots)) {
      throw new Error(`Invalid planting row ${row + 1} in ${dataset}`);
    }
    return Array.from({ length: slots }, (_, slot) => {
      if (omit.includes(slot)) return null;
      const coordinates = start.map((value, axis) => value + (end[axis] - value) * slot / (slots - 1));
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates },
        properties: { id: `${dataset}.r${row + 1}.t${slot + 1}`, species },
      };
    }).filter(Boolean);
  });
}
