/**
 * The far city: every building out to a few kilometres, past the tiles streamed round the
 * camera, so that a view from a hill or from the air reaches the horizon.
 *
 * The far city is read in cells of 960 m, one DataSF request each, nearest first. Each cell's
 * buildings are drawn as blocks by the game's extruder and facade (`buildings.mjs`), with the
 * windows that light up at night, and grouped by the 320 m squares of the streamed tiles: a
 * square whose tile has loaded hides its far blocks, because the tile draws them itself.
 */
import * as THREE from 'three';
import { driveTileKey, driveTileSize } from '../city-drive-tiles.mjs';
import { buildingData, extrude } from './buildings.mjs';

const CELL = driveTileSize * 3;

export class FarCity {
  /**
   * `heightAt` is the ground in metres above the sea; `near(key)` says whether the streamed tile of a 320 m square has
   * loaded; `skip(feature, id)` leaves a building out.
   */
  /** `onCanopy(cell, features)` hears each cell's tree canopy, and `onDrop(cell)` that a cell has gone. */
  /** `read(id, col, row)` gives a DataSF dataset's features in one cell (`datasf-cells.mjs`). */
  constructor({ material, projection, heightAt, bounds, near, skip, read, radius = 5600, maxConcurrent = 6, onChange, onError, onCanopy, onDrop, canopyRadius = 2800 }) {
    Object.assign(this, { material, projection, heightAt, bounds, near, skip, read, radius, maxConcurrent, onChange, onError, onCanopy, onDrop, canopyRadius });
    this.group = new THREE.Group();
    this.group.name = 'explore-far-city';
    this.cells = new Map();
    this.active = 0;
    this.toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
  }

  /** True once every cell within `radius` of a point has loaded or failed. */
  loadedWithin(x, z, radius) {
    const [west, south, east, north] = this.bounds;
    for (let col = Math.floor(Math.max(west, x - radius) / CELL); col <= Math.floor(Math.min(east, x + radius) / CELL); col++) {
      for (let row = Math.floor(Math.max(south, z - radius) / CELL); row <= Math.floor(Math.min(north, z + radius) / CELL); row++) {
        const left = col * CELL, top = row * CELL;
        if (Math.hypot(Math.max(left - x, x - left - CELL, 0), Math.max(top - z, z - top - CELL, 0)) > radius) continue;
        const state = this.cells.get(`${col}/${row}`)?.state;
        if (state !== 'ready' && state !== 'failed') return false;
      }
    }
    return true;
  }

  get status() {
    let loaded = 0, pending = 0;
    for (const cell of this.cells.values()) cell.state === 'ready' ? loaded++ : cell.state === 'loading' && pending++;
    return { loaded, pending };
  }

  /** Loads the cells round `x`, `z`; `height` is the camera's height above the sea, which sees further the higher it is. */
  update(x, z, height = 0) {
    const [west, south, east, north] = this.bounds, wanted = [], radius = Math.min(this.radius + height * 6, this.radius * 1.6);
    for (let col = Math.floor(Math.max(west, x - radius) / CELL); col <= Math.floor(Math.min(east, x + radius) / CELL); col++) {
      for (let row = Math.floor(Math.max(south, z - radius) / CELL); row <= Math.floor(Math.min(north, z + radius) / CELL); row++) {
        const left = col * CELL, top = row * CELL, distance = Math.hypot(Math.max(left - x, x - left - CELL, 0), Math.max(top - z, z - top - CELL, 0));
        if (distance <= radius) wanted.push({ key: `${col}/${row}`, bounds: [left, top, left + CELL, top + CELL], distance });
      }
    }
    const keep = new Set(wanted.map(({ key }) => key));
    for (const [key, cell] of this.cells) {
      const [col, row] = key.split('/').map(Number);
      const far = Math.hypot(Math.max(col * CELL - x, x - col * CELL - CELL, 0), Math.max(row * CELL - z, z - row * CELL - CELL, 0)) > radius + 600;
      if (!keep.has(key) && far) this.drop(key, cell);
    }
    wanted.sort((a, b) => a.distance - b.distance);
    for (const cell of wanted) {
      if (this.active >= this.maxConcurrent) break;
      // Trees are drawn out to a few kilometres; a cell further off is not asked for its canopy.
      if (!this.cells.has(cell.key)) this.load(cell, cell.distance < this.canopyRadius);
    }
    // A square whose streamed tile has arrived draws its own buildings.
    for (const cell of this.cells.values()) for (const mesh of cell.meshes ?? []) mesh.visible = !this.near(mesh.userData.key);
  }

  async load({ key, bounds }, withCanopy) {
    const controller = new AbortController(), cell = { state: 'loading', controller, meshes: null, bounds };
    this.cells.set(key, cell);
    this.active++;
    try {
      const [col, row] = key.split('/').map(Number);
      const [features, canopy] = await Promise.all([
        this.read('building-footprints', col, row),
        this.onCanopy && withCanopy ? this.read('urban-tree-canopy', col, row).catch(() => []) : [],
      ]);
      if (controller.signal.aborted) return;
      if (withCanopy) this.onCanopy?.({ key, bounds }, canopy);
      // One mesh to each 320 m square, so a square can give way to its streamed tile.
      const squares = new Map();
      for (const building of buildingData(features, { bounds, toScene: this.toScene, skip: this.skip, minArea: 12 })) {
        const square = driveTileKey(building.ring[0], building.ring[1]);
        if (!squares.has(square)) squares.set(square, []);
        squares.get(square).push(building);
      }
      cell.meshes = [];
      for (const [square, list] of squares) {
        const mesh = new THREE.Mesh(extrude(list, this.heightAt, { rims: false }), this.material);
        mesh.name = `far-${square}`;
        mesh.userData.key = square;
        mesh.matrixAutoUpdate = false;
        mesh.receiveShadow = true;
        mesh.userData.ownShadows = true;
        mesh.visible = !this.near(square);
        this.group.add(mesh);
        cell.meshes.push(mesh);
      }
      cell.state = 'ready';
      this.onChange?.();
    } catch (error) {
      if (!controller.signal.aborted) {
        cell.state = 'failed';
        this.onError?.(new Error(`Far city cell ${key} unavailable: ${error.message}`));
      }
    } finally {
      this.active--;
    }
  }

  drop(key, cell) {
    cell.controller.abort();
    if (cell.state === 'ready') this.onDrop?.({ key, bounds: cell.bounds });
    for (const mesh of cell.meshes ?? []) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    this.cells.delete(key);
  }
}
