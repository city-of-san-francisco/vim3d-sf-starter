import { mergedGeometry } from './landmark-shapes.mjs';
import { plazaMesh, rod } from './plaza.mjs';
import { streetWidth } from './street-surfaces.mjs';

const lineParts = ({ type, coordinates }) => type === 'MultiLineString' ? coordinates : [coordinates];

function lampPoints(line, projection, spacingM, offsetM) {
  const points = line.map(projection.eastNorth);
  const lamps = [];
  let next = spacingM / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 0.05) continue;
    const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
    for (; next <= walked + length; next += spacingM) {
      const t = (next - walked) / length;
      const [x, y] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      for (const side of [-1, 1]) lamps.push([x + side * offsetM * nx, y + side * offsetM * ny]);
    }
    walked += length;
  }
  return lamps;
}

// Path of Gold standards follow the Market Street centerline on both curbs; their pole inventory is not on DataSF.
export function buildMarketStreetlights(dataset, { projection, bounds: [west, south, east, north] }, options) {
  const { spacingM = 30, curbOffsetM = 0.9, roadWidths = { widthM: 28 }, color = '#5c5935' } = options;
  const iron = [], globes = [];
  for (const { geometry, properties } of dataset.features) {
    if (!geometry || !['LineString', 'MultiLineString'].includes(geometry.type)) continue;
    const offsetM = streetWidth(roadWidths, dataset.source, properties) / 2 + curbOffsetM;
    for (const line of lineParts(geometry)) for (const [x, n] of lampPoints(line, projection, spacingM, offsetM)) {
      if (x < west || x > east || n < south || n > north) continue;
      const anchor = [x, -n];
      const point = (dx, y) => [x + dx, 1.02 + y, -n];
      const metal = [
        rod(point(0, 0), point(0, 0.72), 0.23, 10, 0.15),
        rod(point(0, 0.72), point(0, 6.05), 0.13, 10, 0.08),
        rod(point(0, 6.02), point(0, 6.6), 0.13, 10, 0.055),
      ];
      const lights = [];
      for (const side of [-1, 0, 1]) {
        const dx = side * 0.61, top = side ? 6.17 : 6.65;
        if (side) metal.push(rod(point(0, 5.72), point(dx, 5.97), 0.054), rod(point(dx, 5.96), point(dx, 6.13), 0.10));
        lights.push(rod(point(dx, top - 0.06), point(dx, top + 0.17), 0.15, 8, 0.12),
          rod(point(dx, top + 0.17), point(dx, top + 0.27), 0.12, 8, 0.035));
      }
      iron.push({ anchor, geometry: mergedGeometry(metal) });
      globes.push({ anchor, geometry: mergedGeometry(lights) });
    }
  }
  return [['path-of-gold-posts', iron, color], ['path-of-gold-lanterns', globes, '#f1dda9']]
    .flatMap(([name, parts, partColor]) => parts.length ? [plazaMesh(name,
      mergedGeometry(parts.map(part => part.geometry)), partColor, {
        terrainSolidParts: parts.map(({ anchor, geometry }) => ({ anchor, vertexCount: geometry.positions.length / 3 })),
      })] : []);
}
