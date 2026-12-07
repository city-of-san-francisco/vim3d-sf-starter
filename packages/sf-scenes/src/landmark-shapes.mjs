import { ShapeUtils, Vector2, Vector3 } from 'three';
import { surfaceMesh } from './meshes.mjs';

export const circle = (radius, segments = 32) => Array.from({ length: segments }, (_, i) => {
  const angle = 2 * Math.PI * i / segments;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
});
export const translateRing = (ring, x, y) => ring.map(([u, v]) => [u + x, v + y]);
export const rectangle = (width, height) => [[-width / 2, 0], [width / 2, 0], [width / 2, height], [-width / 2, height]];
export const arch = (width, spring, rise, pointed = false) => [
  [-width / 2, 0], [width / 2, 0],
  ...Array.from({ length: 17 }, (_, i) => {
    const angle = Math.PI * i / 16;
    return [width / 2 * Math.cos(angle), spring + rise * Math.sin(angle) ** (pointed ? 1.65 : 1)];
  }),
];

export function facadeFrame([x, z], [nx, nz]) {
  return (u, y, depth = 0) => [x + nz * u + nx * depth, y, z - nx * u + nz * depth];
}

export function facadeSolid(frame, outline, front, back = front, holes = []) {
  const rings = [outline, ...holes];
  const vectors = ring => ring.map(([x, y]) => new Vector2(x, y));
  const triangles = ShapeUtils.triangulateShape(vectors(outline), holes.map(vectors));
  const origin = new Vector3(...frame(0, 0, 0));
  const axis = (u, y, depth) => new Vector3(...frame(u, y, depth)).sub(origin);
  const mirrored = axis(1, 0, 0).cross(axis(0, 1, 0)).dot(axis(0, 0, 1)) * (Math.sign(front - back) || 1) < 0;
  const points = rings.flat();
  const count = points.length;
  const positions = points.flatMap(([u, y]) => frame(u, y, front));
  const indices = triangles.flat();
  if (back !== front) {
    positions.push(...points.flatMap(([u, y]) => frame(u, y, back)));
    indices.push(...triangles.flatMap(([a, b, c]) => [c + count, b + count, a + count]));
    let start = 0;
    for (const [ringIndex, ring] of rings.entries()) {
      const reverse = ShapeUtils.isClockWise(vectors(ring)) !== (ringIndex !== 0);
      for (let i = 0; i < ring.length; i++) {
        let a = start + i, b = start + (i + 1) % ring.length;
        if (reverse) [a, b] = [b, a];
        indices.push(b, a, a + count, b, a + count, b + count);
      }
      start += ring.length;
    }
  }
  if (mirrored) for (let i = 0; i < indices.length; i += 3) {
    [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }
  return { primitive: 'mesh', positions, indices };
}

export function facadeBox(frame, u, base, width, height, front, back) {
  return facadeSolid(frame, translateRing(rectangle(width, height), u, base), front, back);
}

export function prism(ring, base, height) {
  return { primitive: 'extrude', footprint: ring, base, height };
}

export function discAt(x, z, radius, height) {
  return surfaceMesh([translateRing(circle(radius), x, z)], height);
}

export function mergedGeometry(geometries) {
  const positions = [], indices = [];
  for (const geometry of geometries) {
    const offset = positions.length / 3;
    positions.push(...geometry.positions);
    indices.push(...geometry.indices.map(index => index + offset));
  }
  return { primitive: 'mesh', positions, indices };
}

export function ellipsoid([x, y, z], [rx, ry, rz], segments = 12) {
  const positions = [], indices = [];
  const rows = Math.ceil(segments / 2);
  for (let row = 0; row <= rows; row++) {
    const pitch = Math.PI * row / rows;
    for (let col = 0; col < segments; col++) {
      const yaw = 2 * Math.PI * col / segments;
      positions.push(x + rx * Math.sin(pitch) * Math.cos(yaw), y + ry * Math.cos(pitch),
        z + rz * Math.sin(pitch) * Math.sin(yaw));
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < segments; col++) {
      const a = row * segments + col, b = row * segments + (col + 1) % segments;
      if (row > 0) indices.push(a, b, a + segments);
      if (row < rows - 1) indices.push(b, b + segments, a + segments);
    }
  }
  return { primitive: 'mesh', positions, indices, smooth: true };
}
