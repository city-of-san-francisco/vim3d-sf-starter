import { scanline } from './geometry.mjs';
import { openRing } from './meshes.mjs';

export function footprintAt(features, [lon, lat], project) {
  for (const feature of features) {
    const { type, coordinates } = feature.geometry ?? {};
    const polygons = type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : [];
    const polygon = polygons.find(rings => scanline(rings, lat).some(([left, right]) => left <= lon && lon <= right));
    if (polygon) return { feature, rings: polygon.map(ring => openRing(ring.map(project))) };
  }
}
