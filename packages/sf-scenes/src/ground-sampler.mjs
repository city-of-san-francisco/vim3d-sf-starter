import { Heightfield, drapeFeature } from '@constructive-3d/core';
import { clipRing, extent, scanline } from './geometry.mjs';
import { ringArea } from './meshes.mjs';

const epsilon = 1e-8;

export function groundSampler(grid) {
  const { columns, rows, origin: [x0, z0], spacing: [dx, dz], heights } = grid;
  const xAt = col => x0 + col * dx;
  const zAt = row => z0 + row * dz;
  const gridX = x => (x - x0) / dx;
  const gridZ = z => (z - z0) / dz;
  const bounds = [x0, z0, xAt(columns - 1), zAt(rows - 1)];
  const descriptor = { ...grid, heights: Array.from(heights) };
  const field = new Heightfield(descriptor);
  const cell = (value, samples) => Math.max(0, Math.min(samples - 2, Math.floor(value)));

  function footprintBase(ring) {
    ring = clipRing(ring, bounds);
    if (!ring.length) return null;
    const edge = drapeFeature(field, {
      kind: 'curve', vertices: [...ring, ring[0]].map(([x, z]) => [x, 0, z]),
    });
    let minimum = Infinity;
    for (const [, y] of edge.vertices) minimum = Math.min(minimum, y);
    const [, minZ, , maxZ] = extent(ring);
    for (let row = Math.max(0, Math.ceil(gridZ(minZ))); row <= Math.min(rows - 1, Math.floor(gridZ(maxZ))); row++) {
      for (const [left, right] of scanline([ring], zAt(row))) {
        for (let col = Math.max(0, Math.ceil(gridX(left))); col <= Math.min(columns - 1, Math.floor(gridX(right))); col++) {
          minimum = Math.min(minimum, heights[row * columns + col]);
        }
      }
    }
    return Number.isFinite(minimum) ? minimum : null;
  }

  function drapeSurface({ primitive, positions, indices }, offset, projectHeight = (x, z) => field.sampleHeight(x, z) + offset) {
    const output = { primitive, positions: [], indices: [], smooth: true };
    const vertices = new Map();
    const point = i => [gridX(positions[3 * i]), gridZ(positions[3 * i + 2])];
    const sourceIndices = indices ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
    for (let i = 0; i < sourceIndices.length; i += 3) {
      const triangle = sourceIndices.slice(i, i + 3).map(point);
      const [minU, minV, maxU, maxV] = extent(triangle);
      for (let row = cell(minV, rows); row <= cell(maxV, rows); row++) {
        for (let col = cell(minU, columns); col <= cell(maxU, columns); col++) {
          const clipped = clipRing(triangle, [col, row, col + 1, row + 1]);
          for (const sign of [-1, 1]) {
            const part = splitDiagonal(clipped, col - row, sign);
            if (Math.abs(ringArea(part)) <= epsilon) continue;
            const ids = part.map(([u, v]) => {
              const key = `${Math.round(u * 1e8)}/${Math.round(v * 1e8)}`;
              if (!vertices.has(key)) {
                const x = xAt(u), z = zAt(v);
                vertices.set(key, output.positions.length / 3);
                output.positions.push(x, projectHeight(x, z), z);
              }
              return vertices.get(key);
            });
            for (let j = 1; j < ids.length - 1; j++) {
              if (ids[0] !== ids[j] && ids[j] !== ids[j + 1] && ids[0] !== ids[j + 1]) {
                output.indices.push(ids[0], ids[j], ids[j + 1]);
              }
            }
          }
        }
      }
    }
    return output.indices.length ? output : null;
  }
  return {
    descriptor, bounds, sampleHeight: field.sampleHeight.bind(field), footprintBase, drapeSurface,
    drapeCurve: (vertices, options) => drapeFeature(field, { kind: 'curve', vertices }, options)?.vertices,
  };
}

function splitDiagonal(points, diagonal, sign) {
  const part = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i];
    const da = sign * (a[0] - a[1] - diagonal), db = sign * (b[0] - b[1] - diagonal);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      part.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    if (db >= 0) part.push(b);
  }
  return part;
}
