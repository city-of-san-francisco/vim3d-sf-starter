import { ShapeUtils, Vector2 } from 'three';

// Millimetre precision keeps the serialized modules small without visible error.
const mm = value => Math.round(value * 1000) / 1000 + 0;

/**
 * Collects indexed triangles in a facade frame: `u` runs along the frontage,
 * `y` is up and `v` points out towards the street. Vertices are shared
 * across faces; the Three.js viewer flattens meshes without UVs, so shading
 * stays faceted.
 */
export class MeshBuilder {
  constructor(frame) {
    this.frame = frame;
    this.positions = [];
    this.indices = [];
    this.lookup = new Map();
  }

  vertex(u, y, v) {
    const [x, z] = this.frame.point(u, v);
    return this.scene(x, y, z);
  }

  /** Index of a scene-space vertex, shared with any identical one at millimetre precision. */
  scene(x, y, z) {
    const point = [mm(x), mm(y), mm(z)];
    const key = point.join(' ');
    let index = this.lookup.get(key);
    if (index === undefined) {
      index = this.positions.length / 3;
      this.positions.push(...point);
      this.lookup.set(key, index);
    }
    return index;
  }

  /** A planar polygon of local [u, y, v] points, triangulated as a fan (convex) or with earcut. */
  face(points, convex = true) {
    const ids = points.map(([u, y, v]) => this.vertex(u, y, v));
    if (convex) {
      for (let i = 1; i + 1 < ids.length; i++) this.indices.push(ids[0], ids[i], ids[i + 1]);
      return;
    }
    const plane = dominantPlane(points);
    const triangles = ShapeUtils.triangulateShape(points.map(p => new Vector2(p[plane[0]], p[plane[1]])), []);
    for (const [a, b, c] of triangles) this.indices.push(ids[a], ids[b], ids[c]);
  }

  /**
   * Extrudes a plan ring of [u, v] points vertically from `y` by `height`.
   * `taper` scales the top towards the ring's centroid (1 = straight walls,
   * 0 = a pyramid). Bottom caps are omitted: every piece sits on a surface.
   */
  prism(ring, y, height, { taper = 1, top = true, skip } = {}) {
    if (height <= 0 || ring.length < 3) return;
    const [cu, cv] = centroid(ring);
    const lift = ([u, v]) => [cu + (u - cu) * taper, y + height, cv + (v - cv) * taper];
    for (let i = 0; i < ring.length; i++) {
      if (skip?.(i)) continue;
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const quad = [[a[0], y, a[1]], [b[0], y, b[1]], lift(b), lift(a)];
      if (taper === 0) this.face([quad[0], quad[1], quad[2]]);
      else this.face(quad);
    }
    if (top && taper > 0) this.face(ring.map(lift), isConvex(ring));
  }

  /** Axis-aligned box in the facade frame; the back face (against the wall) is omitted. */
  box(u0, u1, v0, v1, y, height, options) {
    this.prism([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], y, height, { skip: i => i === 0, ...options });
  }

  /**
   * Extrudes an elevation profile of [u, y] points horizontally from `v0` to
   * `v1`: gable pediments, barge boards and pitched roofs.
   */
  profile(points, v0, v1) {
    const convex = isConvex(points);
    this.face(points.map(([u, y]) => [u, y, v1]), convex);
    for (let i = 0; i < points.length; i++) {
      const [au, ay] = points[i], [bu, by] = points[(i + 1) % points.length];
      this.face([[au, ay, v0], [bu, by, v0], [bu, by, v1], [au, ay, v1]]);
    }
  }

  /** Adds an indexed scene-space mesh, such as a panel from `src/facade.mjs`. */
  append({ positions, indices }) {
    const ids = [];
    for (let i = 0; i < positions.length; i += 3) ids.push(this.scene(positions[i], positions[i + 1], positions[i + 2]));
    for (const index of indices) this.indices.push(ids[index]);
  }

  get empty() {
    return !this.indices.length;
  }

  mesh() {
    return { primitive: 'mesh', positions: this.positions, indices: this.indices };
  }
}

function centroid(ring) {
  const sum = ring.reduce(([su, sv], [u, v]) => [su + u, sv + v], [0, 0]);
  return [sum[0] / ring.length, sum[1] / ring.length];
}

function isConvex(ring) {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b, c] = [ring[i], ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-12) continue;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

function dominantPlane(points) {
  const spread = axis => Math.max(...points.map(p => p[axis])) - Math.min(...points.map(p => p[axis]));
  const [u, y, v] = [0, 1, 2].map(spread);
  return v <= Math.min(u, y) ? [0, 1] : u <= y ? [2, 1] : [0, 2];
}
