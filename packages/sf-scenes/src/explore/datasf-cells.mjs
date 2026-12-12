/**
 * DataSF read once per dataset per 960 m cell, and shared.
 *
 * The streamed tiles ask for their buildings, streets, tree canopy and street trees 320 m at a time, and the far city
 * asks for buildings and canopy 960 m at a time. Each request to DataSF takes a few seconds however small it is, so here
 * a request for any part of a cell is answered from one request for the whole cell, five thousand features a page.
 */
import { loadDataSf } from '../sources.mjs';

export const CELL = 960;

export function createDataSfCells(projection, { limits = {} } = {}) {
  const cache = new Map();
  const lonLat = ([minX, minZ, maxX, maxZ]) => {
    const corners = [[minX, minZ], [maxX, maxZ]].map(corner => projection.wgs84(corner));
    return [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])];
  };
  /** Every feature of a dataset in one cell, by its column and row. */
  function cell(id, col, row) {
    const key = `${id}:${col}/${row}`;
    if (!cache.has(key)) {
      const bounds = [col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL];
      const request = loadDataSf(id, lonLat(bounds), {
        signal: AbortSignal.timeout(60_000), maxFeatures: limits[id] ?? 15_000, maxPositions: 600_000, pageSize: 5000,
      }).catch(error => { cache.delete(key); throw error; });
      cache.set(key, request);
    }
    return cache.get(key);
  }
  return {
    cell,
    /** Stands in for `loadDataSf` for a box inside one cell: the cell's features that reach into the box. */
    async read(id, bbox) {
      const [west, south, east, north] = bbox;
      const [x, z] = projection.scene(projection.eastNorth([(west + east) / 2, (south + north) / 2]));
      const features = await cell(id, Math.floor(x / CELL), Math.floor(z / CELL));
      return features.filter(({ geometry }) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const visit = c => {
          if (typeof c[0] === 'number') { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); }
          else for (const inner of c) visit(inner);
        };
        if (geometry?.coordinates) visit(geometry.coordinates);
        return minX <= east && maxX >= west && minY <= north && maxY >= south;
      });
    },
    /** Lets go of the cells further than `radius` from a point. */
    forget(x, z, radius) {
      for (const key of cache.keys()) {
        const [col, row] = key.split(':')[1].split('/').map(Number);
        if (Math.hypot((col + 0.5) * CELL - x, (row + 0.5) * CELL - z) > radius) cache.delete(key);
      }
    },
  };
}
