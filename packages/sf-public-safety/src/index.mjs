const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export const snapshotDays = 7;
export const snapshotRowLimit = 360;

export function snapshotCutoff(now = new Date()) {
  const cutoff = new Date(now.getTime() - snapshotDays * 86400000);
  return localTime.format(cutoff).replace(' ', 'T');
}

export function countByIntersection(features, idField) {
  const seen = new Set();
  const locations = new Map();
  for (const { geometry, properties } of features) {
    const id = properties?.[idField];
    if (!id || seen.has(id) || geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) continue;
    const [lon, lat] = geometry.coordinates;
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) continue;
    seen.add(id);
    const key = `${lon},${lat}`;
    if (!locations.has(key)) locations.set(key, { coordinates: [lon, lat], count: 0 });
    locations.get(key).count++;
  }
  return [...locations.values()];
}
