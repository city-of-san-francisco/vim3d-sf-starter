import { toSceneFills, toScenePoints, toSceneRibbons } from '@constructive-3d/geojson';
import { extent, localProjection } from './geometry.mjs';
import { clipSurfaceMesh, geometryBounds } from './meshes.mjs';
import { layerMeshNamer } from './mesh-names.mjs';
import { treeWellMeshes } from './plaza.mjs';
import { groundTopM, parkTopM, roadTopM, terrainParkTopM } from './surface.mjs';

const geoOrigin = ([lon, lat]) => ({ lat, lon, elevation: 0 });
const sceneBounds = ([minX, minN, maxX, maxN]) => [minX, -maxN, maxX, -minN];
const geoFeature = ({ geometry, properties, id }) => ({ type: 'Feature', geometry, properties, id });

export function featureSeed(id) {
  return [...String(id)].reduce((hash, char) => Math.imul(hash ^ char.codePointAt(0), 16777619), 2166136261) >>> 0;
}

function orderedFeatures(dataset) {
  const records = dataset.features.flatMap(({ geometry, properties }, index) => {
    if (!geometry) return [];
    const id = String(properties[dataset.source.id]);
    return [{ geometry, properties, id, seed: featureSeed(id), feature: { source: dataset.id, index } }];
  });
  return records.sort((a, b) => a.seed - b.seed || a.id.localeCompare(b.id));
}

function renderVisibleFeatures(dataset, { maxFeatures = Infinity }, render) {
  if (maxFeatures !== Infinity && (!Number.isSafeInteger(maxFeatures) || maxFeatures < 0)) {
    throw new Error('maxFeatures must be a nonnegative integer');
  }
  const meshes = [];
  for (const record of orderedFeatures(dataset)) {
    if (maxFeatures === 0) break;
    const parts = render(record);
    if (!parts.length) continue;
    meshes.push(...parts);
    maxFeatures--;
  }
  return meshes;
}

function featureMesh(prefix, { id, feature }, geometry, color) {
  const boundsMeters = geometryBounds(geometry);
  const [x, centerY, z] = boundsMeters.min.map((min, axis) => (min + boundsMeters.max[axis]) / 2);
  return {
    name: `${prefix}-${id.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`,
    geometry, color, center: [x, z], centerY, boundsMeters, feature,
  };
}

function treeGeometry(x, z, radius, height) {
  const positions = [], indices = [];
  function ring(level, size, count) {
    for (let i = 0; i < count; i++) {
      const theta = 2 * Math.PI * i / count;
      positions.push(x + size * Math.cos(theta), level, z + size * Math.sin(theta));
    }
  }
  function sides(base, count) {
    for (let i = 0; i < count; i++) {
      const a = base + i, b = base + (i + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  const y = groundTopM;
  ring(y, radius * 0.10, 4);
  ring(y + height * 0.55, radius * 0.07, 4);
  sides(0, 4);
  ring(y + height * 0.34, radius * 0.54, 7);
  ring(y + height * 0.61, radius, 7);
  ring(y + height * 0.86, radius * 0.63, 7);
  sides(8, 7);
  sides(15, 7);
  const tip = positions.length / 3;
  positions.push(x, y + height, z);
  for (let i = 0; i < 7; i++) indices.push(22 + i, tip, 22 + (i + 1) % 7);
  return { primitive: 'mesh', positions, indices };
}

function treeProfile(x, z, rings, sides, baseM = groundTopM) {
  const positions = [], indices = [];
  for (const [height, radius] of rings) for (let i = 0; i < sides; i++) {
    const angle = 2 * Math.PI * i / sides;
    positions.push(x + radius * Math.cos(angle), baseM + height, z + radius * Math.sin(angle));
  }
  const top = (rings.length - 1) * sides;
  for (let base = 0; base < top; base += sides) for (let i = 0; i < sides; i++) {
    const a = base + i, b = base + (i + 1) % sides;
    indices.push(a, a + sides, b, b, a + sides, b + sides);
  }
  for (let i = 1; i < sides - 1; i++) {
    indices.push(0, i, i + 1, top, top + i + 1, top + i);
  }
  return { primitive: 'mesh', positions, indices };
}

const palmPattern = /palm|phoenix|washingtonia|syagrus/i;

function palmCrownGeometry(x, z, height) {
  const positions = [], indices = [];
  const crownY = groundTopM + height;
  const fronds = 6;
  for (let i = 0; i < fronds; i++) {
    const angle = (2 * Math.PI * i) / fronds;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const px = -sin, pz = cos;
    const base = positions.length / 3;
    positions.push(
      x + cos * 0.2 + px * 0.25, crownY + 0.2, z + sin * 0.2 + pz * 0.25,
      x + cos * 0.2 - px * 0.25, crownY + 0.2, z + sin * 0.2 - pz * 0.25,
      x + cos * 1.9 + px * 0.32, crownY + 0.55, z + sin * 1.9 + pz * 0.32,
      x + cos * 1.9 - px * 0.32, crownY + 0.55, z + sin * 1.9 - pz * 0.32,
      x + cos * 3.1, crownY - 0.35, z + sin * 3.1,
    );
    indices.push(
      base, base + 2, base + 1,
      base + 1, base + 2, base + 3,
      base + 2, base + 4, base + 3,
      base, base + 1, base + 2,
      base + 1, base + 3, base + 2,
      base + 2, base + 3, base + 4,
    );
  }
  return { primitive: 'mesh', positions, indices };
}

export function buildTrees(dataset, { origin, bounds }, options) {
  const [minX, minZ, maxX, maxZ] = sceneBounds(bounds);
  const colors = options.colors ?? [options.color ?? '#52764a'];
  const { profile = 'street', trunkColor = '#797163', palmSpecies = false, baseM = groundTopM } = options;
  if (profile !== 'street' && profile !== 'pollarded' && profile !== 'palm') {
    throw new Error(`Unknown tree profile: ${profile}`);
  }
  return renderVisibleFeatures(dataset, options, record => {
    if (!['Point', 'MultiPoint'].includes(record.geometry.type)) throw new Error('geo:trees requires point features');
    const points = toScenePoints(geoFeature(record), geoOrigin(origin));
    const stature = 0.8 + (record.seed % 100) / 180;
    const isPalm = profile === 'palm' || (palmSpecies && palmPattern.test(record.properties?.species ?? ''));
    return points.flatMap(({ position: [x, , z], id }, i) => {
      if (x < minX || x > maxX || z < minZ || z > maxZ) return [];
      const part = { ...record, id: points.length === 1 ? id : `${id}.p${i + 1}` };
      const color = colors[record.seed % colors.length];
      if (isPalm) {
        const height = 10.2 + (record.seed % 3) * 1.1;
        const trunk = treeProfile(x, z, [[0, 0.34], [height * 0.5, 0.28], [height, 0.24]], 7);
        return [
          featureMesh('tree-palm-trunk', part, trunk, '#6b5a4b'),
          featureMesh('tree-palm', part, palmCrownGeometry(x, z, height), '#35603a'),
        ];
      }
      if (profile === 'pollarded') {
        const crown = treeProfile(x, z, [[2.65, 0.63], [2.99, 1.05], [3.88, 1.12], [4.5, 0.65]], 8, baseM);
        const trunk = treeProfile(x, z, [[0, 0.18], [0.25, 0.14], [2.92, 0.10]], 6, baseM);
        return [featureMesh('tree', part, crown, color), featureMesh('tree-trunk', part, trunk, trunkColor)];
      }
      return [featureMesh('tree', part, treeGeometry(x, z, stature * 2.1, stature * 6.4), color)];
    });
  });
}

export function buildTreeWells(dataset, { origin, bounds }, options) {
  const [minX, minZ, maxX, maxZ] = sceneBounds(bounds);
  const points = renderVisibleFeatures(dataset, options, record =>
    toScenePoints(geoFeature(record), geoOrigin(origin)).flatMap(({ position: [x, , z] }) =>
      x >= minX && z >= minZ && x <= maxX && z <= maxZ ? [[x, z]] : []));
  return treeWellMeshes(points, options);
}

function buildPolygonCover(dataset, { origin, bounds }, options, { type, prefix, color, elevation }) {
  const box = sceneBounds(bounds);
  const colors = options.colors ?? [color];
  return renderVisibleFeatures(dataset, options, record => {
    const { geometry } = record;
    if (geometry.type !== 'MultiPolygon' && geometry.type !== 'Polygon') throw new Error(`${type} requires polygon features`);
    const { partBounds } = options;
    const parts = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
    const shape = partBounds ? { type: 'MultiPolygon', coordinates: parts.filter(([outer]) => outer.every(([lon, lat]) =>
      lon >= partBounds[0] && lat >= partBounds[1] && lon <= partBounds[2] && lat <= partBounds[3])) } : geometry;
    const fills = toSceneFills(geoFeature({ ...record, geometry: shape }), geoOrigin(origin));
    return fills.flatMap(({ geometry, id }, index) => {
      const mesh = clipSurfaceMesh(geometry, elevation, box);
      if (!mesh) return [];
      const part = fills.length === 1 ? record : { ...record, id: `${id}.p${index + 1}` };
      return [featureMesh(prefix, part, mesh, colors[record.seed % colors.length])];
    });
  });
}

export const buildShoreline = (dataset, frame, options) => buildPolygonCover(dataset, frame, options,
  { type: 'geo:shoreline', prefix: 'shoreline', color: '#79906c', elevation: groundTopM });

export const buildParcels = (dataset, frame, options) => buildPolygonCover(dataset, frame, options,
  { type: 'geo:parcels', prefix: 'parcel', color: '#c7bfad', elevation: groundTopM + 0.025 });

export function buildCanopy(dataset, frame, options) {
  const cover = buildPolygonCover(dataset, frame, options,
    { type: 'geo:canopy', prefix: 'canopy', color: '#346940', elevation: parkTopM + 0.12 });
  if (!options.treeScatter) return cover;
  const { bbox: [west, south, east, north], spacingM } = options.treeScatter;
  if (!Number.isFinite(spacingM) || spacingM <= 0) throw new Error('Invalid canopy tree spacing');
  const projection = localProjection(frame.origin);
  const [left, near, right, far] = extent([[west, south], [west, north], [east, south], [east, north]]
    .map(point => projection.scene(projection.eastNorth(point))));
  const cells = new Set();
  const trees = [];
  for (const { geometry: { positions, indices }, color, feature } of cover) {
    for (let i = 0; i < indices.length; i += 3) {
      const [[ax, az], [bx, bz], [cx, cz]] = indices.slice(i, i + 3)
        .map(vertex => [positions[vertex * 3], positions[vertex * 3 + 2]]);
      const x = (ax + bx + cx) / 3, z = (az + bz + cz) / 3;
      if (x < left || x > right || z < near || z > far) continue;
      const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
      if (area < spacingM ** 2 / 12) continue;
      const id = `${Math.floor(x / spacingM)}.${Math.floor(z / spacingM)}`;
      if (cells.has(id)) continue;
      cells.add(id);
      const scale = 0.9 + (featureSeed(id) % 80) / 100;
      trees.push(featureMesh('canopy-tree', { id, feature }, treeGeometry(x, z, scale * 3.1, scale * 8.5), color));
    }
  }
  return [...cover, ...trees];
}

export function buildGroundCover(dataset, frame, { liftM = 0.04, color = '#c8c1af', material, ...options }) {
  if (!Number.isFinite(liftM) || liftM < 0 || liftM > 0.08) throw new Error('Ground cover lift must be from 0 to 0.08 m');
  return buildPolygonCover(dataset, frame, options,
    { type: 'geo:ground-cover', prefix: 'ground-cover', color, elevation: parkTopM + liftM })
    // Draped on terrain a cover is seen from further off: it clears the park by more, and stays under the canopy.
    .map(mesh => ({ ...mesh, terrainOffset: terrainParkTopM + 0.08 + 2 * liftM, ...(material && { material }) }));
}

export const buildWater = (dataset, frame, options) => buildPolygonCover(dataset, frame, options,
  { type: 'geo:water', prefix: 'water', color: '#4f8f98', elevation: parkTopM + 0.22 });

export function buildRibbons(dataset, { origin, bounds }, options, materials) {
  const box = sceneBounds(bounds);
  const { material, color, widthM, classWidthsM, liftM = 0 } = options;
  if (!Number.isFinite(liftM) || liftM < 0) throw new Error(`Invalid ribbon lift: ${liftM}`);
  if (material && !Object.hasOwn(materials, material)) throw new Error(`Unknown material: ${material}`);
  const name = layerMeshNamer({ ...options, kind: 'streets' });
  return orderedFeatures(dataset).flatMap(record => {
    if (options.includeIds && !options.includeIds.includes(record.id)) return [];
    const { properties, id } = record;
    const width = classWidthsM?.[properties[dataset.source.streetClass]] ?? widthM;
    if (!Number.isFinite(width) || width <= 0) throw new Error(`Invalid street width: ${width}`);
    const ribbons = toSceneRibbons(geoFeature({ ...record, properties: { ...properties, width } }),
      geoOrigin(origin), { widthProperty: 'width' });
    return ribbons.flatMap(({ geometry }, i) => {
      const mesh = clipSurfaceMesh(geometry, roadTopM + liftM, box);
      if (!mesh) return [];
      return [{ ...featureMesh('street', record, mesh, color), material,
        ...(liftM > 0 ? { terrainOffset: 1 + liftM } : {}),
        name: name({ id, label: properties[dataset.source.name], part: i + 1, count: ribbons.length, segment: 1 }) }];
    });
  });
}
