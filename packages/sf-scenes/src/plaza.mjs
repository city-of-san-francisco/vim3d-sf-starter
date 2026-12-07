import { BoxGeometry, CylinderGeometry, Quaternion, Vector3 } from 'three';
import { localProjection } from './geometry.mjs';
import { circle, ellipsoid, mergedGeometry, prism, translateRing } from './landmark-shapes.mjs';
import { geometryBounds, surfaceMesh } from './meshes.mjs';
import { parkTopM } from './surface.mjs';

export function layoutFrame(origin, { anchor = origin, bearingDeg = 90 } = {}) {
  const projection = localProjection(origin);
  const [east, north] = projection.eastNorth(anchor);
  const angle = bearingDeg * Math.PI / 180;
  const s = Math.sin(angle), c = Math.cos(angle);
  return ([u, v]) => [east + s * u - c * v, -north - c * u - s * v];
}

export const rect = ([left, south, right, north]) =>
  [[left, south], [right, south], [right, north], [left, north]];

export function plazaMesh(name, geometry, color, finish = {}) {
  const boundsMeters = geometryBounds(geometry);
  const [x, centerY, z] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
  return { name, geometry, color, center: [x, z], centerY, boundsMeters, ...finish };
}

function meshData(geometry) {
  return { primitive: 'mesh', positions: [...geometry.attributes.position.array], indices: [...geometry.index.array] };
}

export function block([x, y, z], size, yaw = 0) {
  return meshData(new BoxGeometry(...size).rotateY(yaw).translate(x, y, z));
}

export function rod(start, end, radius, sides = 8, tipRadius = radius) {
  const from = new Vector3(...start), to = new Vector3(...end);
  const delta = to.clone().sub(from);
  const length = delta.length();
  if (!length) throw new Error('Rod endpoints must differ');
  const rotate = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  const center = from.lerp(to, 0.5);
  return meshData(new CylinderGeometry(tipRadius, radius, length, sides)
    .applyQuaternion(rotate).translate(center.x, center.y, center.z));
}

export function plazaSurfaces(origin, { frame, panels }) {
  const place = layoutFrame(origin, frame);
  return panels.flatMap(({ id, bounds, outline, holes = [], topM, terrainTopM = topM, thicknessM, color, material, grainM, speckle }) => {
    const rings = [outline ?? rect(bounds), ...holes].map(ring => ring.map(place));
    const geometry = thicknessM ? prism(rings[0], topM - thicknessM, thicknessM) : surfaceMesh(rings, topM);
    if (grainM && geometry.primitive === 'mesh') {
      geometry.uvs = rings.flat().flatMap(([x, z]) => [x / grainM, z / grainM]);
    }
    const meshes = [plazaMesh(id, geometry, color,
      { ...(material && { material, tint: true }), roughness: 0.93, terrainTopM })];
    if (speckle && bounds) {
      const [l, b, r, t] = bounds;
      const count = Math.round((r - l) * (t - b) * speckle.density);
      const stones = speckle.colors.map(() => ({ primitive: 'mesh', positions: [], indices: [] }));
      const random = i => {
        let n = Math.imul(i + 1, 0x9e3779b1);
        n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
        return ((n ^ (n >>> 13)) >>> 0) / 0x100000000;
      };
      for (let i = 0; i < count; i++) {
        const u = l + 0.1 + random(i * 3) * (r - l - 0.2);
        const v = b + 0.1 + random(i * 3 + 1) * (t - b - 0.2);
        const s = speckle.sizeM * (0.45 + random(i * 3 + 2));
        const { positions, indices } = stones[i % stones.length];
        const first = positions.length / 3;
        for (const point of [[u - s, v], [u + s, v], [u, v + s]]) {
          const [x, z] = place(point);
          positions.push(x, topM + 0.002, z);
        }
        indices.push(first, first + 1, first + 2);
      }
      for (const [i, stone] of stones.entries()) if (stone.indices.length) {
        meshes.push(plazaMesh(`${id}-gravel-${i + 1}`, stone, speckle.colors[i], { terrainTopM: terrainTopM + 0.002 }));
      }
    }
    return meshes;
  });
}

export function plazaSteps(origin, { frame, runs }) {
  const place = layoutFrame(origin, frame);
  return runs.flatMap(({ id, bounds: [left, south, right, north], count, treadM, riseM, topM, color }) =>
    Array.from({ length: count }, (_, i) => plazaMesh(`${id}-${i + 1}`,
      prism(rect([left + i * treadM, south, right, north]).map(place), topM - count * riseM, (i + 1) * riseM),
      color, { roughness: 0.88, terrainTopM: topM - (count - i - 1) * riseM })));
}

export function plazaFurniture(origin, { frame, benches = [], lamps = [], baseM = parkTopM, prefix = 'plaza' }) {
  const place = layoutFrame(origin, frame);
  const wood = [], metal = [], glass = [];
  const add = (parts, anchor, ...geometry) => parts.push({ anchor, geometry: mergedGeometry(geometry) });
  const at = (u, v, y) => {
    const [x, z] = place([u, v]);
    return [x, baseM + y, z];
  };
  for (const [u, v, direction = 1] of benches) {
    const anchor = place([u, v]), seat = [], legs = [];
    const back = v + direction * 0.23;
    for (let i = -2; i <= 2; i++) seat.push(rod(at(u - 1.04, v + i * 0.085, 0.48), at(u + 1.04, v + i * 0.085, 0.48), 0.049, 4));
    for (const y of [0.68, 0.80, 0.92]) seat.push(rod(at(u - 1.04, back, y), at(u + 1.04, back, y), 0.058, 4));
    for (const offset of [-0.78, 0.78]) {
      legs.push(rod(at(u + offset, v - direction * 0.15, 0), at(u + offset, v - direction * 0.15, 0.47), 0.052),
        rod(at(u + offset, back, 0), at(u + offset, back, 0.94), 0.045));
    }
    add(wood, anchor, ...seat);
    add(metal, anchor, ...legs);
  }
  for (const [u, v] of lamps) {
    const anchor = place([u, v]), frame = [
      rod(at(u, v, 0), at(u, v, 0.48), 0.21, 10, 0.16),
      rod(at(u, v, 0.45), at(u, v, 3.35), 0.105, 10, 0.061),
    ], globes = [];
    for (const side of [-1, 1]) {
      frame.push(rod(at(u, v, 3.19), at(u + side * 0.39, v, 3.55), 0.045),
        rod(at(u + side * 0.39, v, 3.48), at(u + side * 0.39, v, 3.56), 0.15, 10, 0.10));
      globes.push(ellipsoid(at(u + side * 0.39, v, 3.73), [0.16, 0.21, 0.16]));
    }
    add(metal, anchor, ...frame);
    add(glass, anchor, ...globes);
  }
  return [
    [`${prefix}-seats`, wood, '#7d512e'], [`${prefix}-painted-iron`, metal, '#384245'],
    [`${prefix}-lamp-globes`, glass, '#eee4c7'],
  ].flatMap(([id, parts, color]) => {
    if (!parts.length) return [];
    const terrainSolidParts = parts.map(({ anchor, geometry }) => ({ anchor, vertexCount: geometry.positions.length / 3 }));
    return [plazaMesh(id, mergedGeometry(parts.map(part => part.geometry)), color, { terrainSolidParts })];
  });
}

export function treeWellMeshes(points, { radiusM, topM, rimM, soilColor, rimColor, sides = 8 }) {
  if (!points.length) return [];
  const outer = circle(radiusM, sides);
  const inner = circle(radiusM - rimM, sides);
  const rims = [], soil = [];
  for (const [x, z] of points) {
    const outside = translateRing(outer, x, z);
    const inside = translateRing(inner, x, z);
    rims.push(surfaceMesh([outside, inside], topM));
    soil.push(surfaceMesh([inside], topM - 0.028));
  }
  return [plazaMesh('tree-well-stone-rims', mergedGeometry(rims), rimColor, { terrainTopM: topM }),
    plazaMesh('tree-well-soil', mergedGeometry(soil), soilColor, { terrainTopM: topM - 0.028 })];
}
