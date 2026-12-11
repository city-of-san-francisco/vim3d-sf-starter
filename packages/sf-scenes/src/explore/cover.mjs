/**
 * What the ground is, over the same square as the sea (`sea.mjs`): one texel every eight
 * metres or so, with a weight for each kind of ground in its four channels.
 *
 *  - red: lawn, from DataSF's Recreation and Parks properties, read once at the start.
 *  - green: sand, where the sea world found a beach.
 *  - blue: woodland floor, under DataSF's Urban Tree Canopy, painted as each tile arrives.
 *  - alpha: paving, along the streets and round the buildings of each tile.
 *
 * Whatever is left is a back yard. The ground material (`ground.mjs`) mixes the game's
 * ground textures by these weights.
 */
import * as THREE from 'three';
import { localProjection } from '../geometry.mjs';
import { loadDataSf } from '../sources.mjs';

const SIZE = 2048;
const LAWN = 0, SAND = 1, WOOD = 2, PAVED = 3;
/** How far either side of a street's centre line is paved: the roadway and its two pavements, or a park drive alone. */
const STREET_HALF = 11, PARK_DRIVE_HALF = 4.5;

export class CoverMap {
  constructor({ origin, sea }) {
    this.projection = localProjection(origin);
    this.sea = sea;
    this.size = SIZE;
    this.data = new Uint8Array(SIZE * SIZE * 4);
    this.texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat);
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.needsUpdate = true;
    this.dirty = false;
    this.paintSand();
  }

  /** Grid coordinates of a scene point. */
  at(x, z) {
    const { centre: [cx, cz], side } = this.sea;
    return [((x - cx) / side + 0.5) * SIZE - 0.5, ((z - cz) / side + 0.5) * SIZE - 0.5];
  }

  /** The weight of a kind of ground at a scene point, 0 to 1. */
  weight(x, z, channel) {
    const [fx, fz] = this.at(x, z), i = Math.round(fx), j = Math.round(fz);
    if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) return 0;
    return this.data[(j * SIZE + i) * 4 + channel] / 255;
  }

  lawn(x, z) { return this.weight(x, z, LAWN); }
  wood(x, z) { return this.weight(x, z, WOOD); }
  paved(x, z) { return this.weight(x, z, PAVED); }

  /** Sand where the sea world found a beach, and paving where it found a pier. */
  paintSand() {
    const { sand, pier, n } = this.sea, data = this.data;
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const k = Math.min(n - 1, Math.round(((j + 0.5) / SIZE) * (n - 1))) * n + Math.min(n - 1, Math.round(((i + 0.5) / SIZE) * (n - 1)));
      if (sand[k] > 0) data[(j * SIZE + i) * 4 + SAND] = Math.round(sand[k] * 255);
      if (pier?.[k] > 0) data[(j * SIZE + i) * 4 + PAVED] = 255;
    }
    this.dirty = true;
  }

  /** Reads the parks for the whole square and lays lawn over them. */
  async loadParks({ signal } = {}) {
    const { centre: [cx, cz], side } = this.sea, half = side / 2;
    const corners = [[cx - half, cz - half], [cx + half, cz + half]].map(corner => this.projection.wgs84(corner));
    const bbox = [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]),
      Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])];
    const parks = await loadDataSf('rec-park-properties', bbox, { signal, maxFeatures: 2000 });
    for (const feature of parks) this.polygons(feature.geometry, rings => this.fill(rings, LAWN, 255));
    this.dirty = true;
    return parks.length;
  }

  /** Paints one streamed tile: its tree canopy as woodland, its streets and the ground round its buildings as paving. */
  paintTile({ canopy = [], streets = [], buildings = [] }) {
    for (const feature of canopy) this.polygons(feature.geometry, rings => this.fill(rings, WOOD, 255));
    for (const feature of streets) {
      const lines = feature.geometry?.type === 'LineString' ? [feature.geometry.coordinates]
        : feature.geometry?.type === 'MultiLineString' ? feature.geometry.coordinates : [];
      for (const line of lines) {
        const points = line.map(coordinate => this.at(...this.scene(coordinate)));
        for (let k = 1; k < points.length; k++) {
          const [ax, ay] = points[k - 1], [bx, by] = points[k], o = (Math.round((ay + by) / 2) * SIZE + Math.round((ax + bx) / 2)) * 4;
          const park = this.data[o + LAWN] > 127 || this.data[o + WOOD] > 127;
          this.stroke(points[k - 1], points[k], park ? PARK_DRIVE_HALF : STREET_HALF, PAVED);
        }
      }
    }
    for (const rings of buildings) this.fill(rings.map(ring => ring.map(([x, z]) => this.at(x, z))), PAVED, 255, 1);
    this.dirty = true;
  }

  /** Sends the map to the graphics card if it has changed, at most every `seconds`. */
  upload(now, seconds = 1) {
    if (!this.dirty || now - (this.uploaded ?? -Infinity) < seconds) return false;
    this.texture.needsUpdate = true;
    this.dirty = false;
    this.uploaded = now;
    return true;
  }

  scene(coordinate) {
    return this.projection.scene(this.projection.eastNorth(coordinate));
  }

  polygons(geometry, each) {
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
    for (const rings of polygons) each(rings.map(ring => ring.map(coordinate => this.at(...this.scene(coordinate)))));
  }

  /** Fills rings given in grid coordinates (the first an outline, the rest holes), grown by `grow` texels. */
  fill(rings, channel, value, grow = 0) {
    const data = this.data, ys = rings[0].map(([, y]) => y);
    const top = Math.max(0, Math.ceil(Math.min(...ys) - grow)), bottom = Math.min(SIZE - 1, Math.floor(Math.max(...ys) + grow));
    for (let j = top; j <= bottom; j++) {
      const cuts = [];
      for (const ring of rings) for (let a = 0; a < ring.length; a++) {
        const [ax, ay] = ring[a], [bx, by] = ring[(a + 1) % ring.length];
        if ((ay <= j) !== (by <= j)) cuts.push(ax + ((j - ay) / (by - ay)) * (bx - ax));
      }
      cuts.sort((p, q) => p - q);
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        for (let i = Math.max(0, Math.ceil(cuts[c] - grow)); i <= Math.min(SIZE - 1, Math.floor(cuts[c + 1] + grow)); i++) {
          const o = (j * SIZE + i) * 4 + channel;
          if (data[o] < value) data[o] = value;
        }
      }
    }
  }

  /** Paints a band `half` metres either side of a segment given in grid coordinates, with soft edges. */
  stroke([ax, ay], [bx, by], half, channel) {
    const texel = this.sea.side / SIZE, r = half / texel, data = this.data;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1)), maxX = Math.min(SIZE - 1, Math.ceil(Math.max(ax, bx) + r + 1));
    const minY = Math.max(0, Math.floor(Math.min(ay, by) - r - 1)), maxY = Math.min(SIZE - 1, Math.ceil(Math.max(ay, by) + r + 1));
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy || 1;
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      const t = Math.max(0, Math.min(1, ((i - ax) * dx + (j - ay) * dy) / length2));
      const d = Math.hypot(i - (ax + t * dx), j - (ay + t * dy));
      const v = Math.round(255 * Math.max(0, Math.min(1, r + 0.5 - d)));
      const o = (j * SIZE + i) * 4 + channel;
      if (data[o] < v) data[o] = v;
    }
  }
}
