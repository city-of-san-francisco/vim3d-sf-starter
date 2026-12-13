import { countByIntersection } from '@sf-starter/public-safety';
import { buildPointColumns } from './point-columns.mjs';

const styles = {
  'fire-ems-calls': { prefix: 'ems', radius: 10, sides: 6, color: '#ff5a2c', pulseHz: 0.8 },
  'sfpd-incidents': { prefix: 'pd', radius: 8, sides: 4, color: '#26e6ff', pulseHz: 1.2 },
};

export function buildSafetyMarkers(fire, police, frame, buildings) {
  const intersections = [fire, police].map(({ features, source }) => countByIntersection(features, source.id));
  const locations = intersections.map(points => new Set(points.map(({ coordinates }) => coordinates.join(','))));
  const separation = (styles[fire.id].radius + styles[police.id].radius + 6) / 2;
  return [fire, police].flatMap(({ id }, layer) => {
    const { prefix, radius, sides, color, pulseHz } = styles[id];
    const offset = layer === 0 ? -separation : separation;
    const paired = locations[1 - layer];
    const features = intersections[layer].map(({ coordinates, count }, index) => ({
      geometry: { type: 'Point', coordinates },
      properties: { id: index + 1, count, offsetX: paired.has(coordinates.join(',')) ? offset : 0 },
    }));
    return buildPointColumns({ features, source: { id: 'id' } }, frame, buildings, prefix, ({ count, offsetX }) => ({
      radius, sides, color, height: 22 + 20 * Math.sqrt(count), emission: { strength: 0.85, pulseHz }, offsetX,
    }));
  });
}
