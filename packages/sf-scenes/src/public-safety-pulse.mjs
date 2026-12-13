import { countByIntersection } from '@sf-starter/public-safety';
import { buildPointMarkers } from './civic-pulse.mjs';

const styles = {
  'fire-ems-calls': { prefix: 'ems', radius: 10, sides: 6, color: '#ff5a2c', pulseHz: 0.8 },
  'sfpd-incidents': { prefix: 'pd', radius: 8, sides: 4, color: '#26e6ff', pulseHz: 1.2 },
};

export function buildSafetyMarkers(dataset, frame, buildings) {
  const { prefix, radius, sides, color, pulseHz } = styles[dataset.id];
  const features = countByIntersection(dataset.features, dataset.source.id).map(({ coordinates, count }, index) => ({
    geometry: { type: 'Point', coordinates }, properties: { id: index + 1, count },
  }));
  return buildPointMarkers({ features, source: { id: 'id' } }, frame, buildings, prefix, ({ count }) => ({
    radius, sides, color, height: 22 + 20 * Math.sqrt(count), emission: { strength: 0.85, pulseHz },
  }));
}
