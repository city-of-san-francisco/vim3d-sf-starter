import { clipSegment } from './geometry.mjs';
import { mergedGeometry } from './landmark-shapes.mjs';
import { openRing, ringArea, surfaceMesh, clippedSurfaceMesh } from './meshes.mjs';
import { plazaMesh } from './plaza.mjs';
import { streetSurfaces, streetWidth, surfaceFootprint, uncoveredSurface } from './street-surfaces.mjs';
import { roadTopM } from './surface.mjs';

export function withRoadWidths(settings, nodes) {
  if (!settings.options?.roadLayer) return settings;
  const { roadLayer, ...options } = settings.options;
  const roads = nodes.get(roadLayer);
  const widths = roads?.props?.find(prop => prop.name === 'options')?.value;
  if (roads?.type !== 'geo:roads' || !Number.isFinite(widths?.widthM)) {
    throw new Error(`Invalid road width source: ${roadLayer}`);
  }
  const { widthM, classWidthsM, streetWidthsM } = widths;
  return { ...settings, options: { ...options, roadWidths: { widthM, classWidthsM, streetWidthsM } } };
}

const lineParts = ({ type, coordinates }) => type === 'MultiLineString' ? coordinates : [coordinates];
const isLine = geometry => geometry && ['LineString', 'MultiLineString'].includes(geometry.type);
const batch = (name, parts, color, terrainTopM) => parts.length
  ? [plazaMesh(name, mergedGeometry(parts), color, { terrainTopM })] : [];

function strips(geometry, projection, bounds, trim, makeStrip) {
  return lineParts(geometry).flatMap(line => {
    const points = line.map(projection.eastNorth);
    return points.slice(1).flatMap((b, i) => {
      const a = points[i];
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (length < 0.05) return [];
      const normal = [-dy / length, dx / length];
      const inset = (p, m) => [p[0] + m * dx / length, p[1] + m * dy / length];
      const segment = clipSegment(inset(a, i === 0 ? Math.min(trim, length / 4) : 0),
        inset(b, i === points.length - 2 ? -Math.min(trim, length / 4) : 0), bounds);
      if (!segment) return [];
      return makeStrip(normal).map(({ center, width }) => {
        const point = (p, side) => projection.scene(p.map((n, axis) => n + (center + side * width / 2) * normal[axis]));
        const [start, end] = segment;
        return [point(start, 1), point(end, 1), point(end, -1), point(start, -1)];
      });
    });
  });
}

const compass = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0], NE: [1, 1], NW: [-1, 1], SE: [1, -1], SW: [-1, -1] };

export function buildSidewalks(dataset, { projection, bounds }, options, streets) {
  const { color = '#c4bbaa', roadWidths } = options;
  const roads = new Map(streets?.features.map(feature => [String(feature.properties[streets.source.id]), feature]));
  const covered = [...roads.values()].filter(({ geometry }) => isLine(geometry))
    .flatMap(road => streetSurfaces(road, streets.source, roadWidths, projection, bounds)
      .map(({ ring }) => surfaceFootprint(ring)));
  const parts = dataset.features.flatMap(({ properties }) => {
    const width = Number(properties.sidewalk_f) * 0.3048;
    const side = properties.side?.toUpperCase();
    const direction = compass[side];
    const road = roads.get(String(properties.cnn));
    const geometry = road?.geometry;
    if (!(width > 0) || !isLine(geometry) || (!direction && side !== 'BOTH')) return [];
    const roadWidth = streetWidth(roadWidths, streets.source, road.properties);
    return strips(geometry, projection, bounds, 4, ([x, y]) =>
      (direction ? [x * direction[0] + y * direction[1] >= 0 ? 1 : -1] : [1, -1]).map(sign =>
        ({ center: sign * (roadWidth + width) / 2, width }))).flatMap(ring => {
      const polygons = uncoveredSurface(ring, covered);
      covered.push(surfaceFootprint(ring));
      return polygons.map(polygon => surfaceMesh(polygon, 1.02));
    });
  });
  return batch('context-sidewalk-paving', parts, color, 1.12);
}

export function buildGreenBikeways(dataset, { projection, bounds }, options) {
  const { widthM = 1.8, curbInsetM = 0.4, color = '#4b926a' } = options;
  const street = new Map();
  for (const { geometry, properties } of dataset.features) {
    if (!isLine(geometry)) continue;
    const key = properties.cnn;
    if (!street.has(key)) street.set(key, []);
    street.get(key).push({ geometry, properties });
  }
  const parts = [...street.values()].flatMap(records => {
    const { geometry, properties } = records[0];
    const curb = options.streetWidthsM?.[properties.streetname] / 2;
    if (!(curb > widthM)) return [];
    return strips(geometry, projection, bounds, 3, ([nx, ny]) => {
      const lanes = new Set(records.flatMap(({ properties: { dir, double } }) => {
        const direction = compass[dir];
        if (direction) return [nx * direction[1] - ny * direction[0] > 0 ? 1 : -1];
        return String(double) === '0' ? [1] : String(double) === '1' ? [-1] : [];
      }));
      return [...lanes].map(sign => ({ center: sign * (curb - curbInsetM - widthM / 2), width: widthM }));
    }).map(ring => surfaceMesh([ring], roadTopM + 0.015));
  });
  return batch('green-bikeway-paint', parts, color, 1.015);
}

export function buildTrafficIslands(dataset, { projection, bounds: [minX, minN, maxX, maxN] }, options) {
  const bounds = [minX, -maxN, maxX, -minN];
  return dataset.features.flatMap(({ geometry, properties }) => {
    if (!isLine(geometry)) return [];
    return lineParts(geometry).flatMap((line, i) => {
      if (line.length < 4 || !line[0].every((coordinate, axis) => coordinate === line.at(-1)[axis])) return [];
      const ring = openRing(line.map(point => projection.scene(projection.eastNorth(point))));
      if (Math.abs(ringArea(ring)) < 0.1) return [];
      const topM = 1.11;
      const mesh = clippedSurfaceMesh([ring], topM, bounds);
      return mesh ? [plazaMesh(`traffic-island-${properties.objectid}-${i + 1}`, mesh,
        options.color ?? '#c5b7a4', { terrainTopM: 1.21 })] : [];
    });
  });
}
