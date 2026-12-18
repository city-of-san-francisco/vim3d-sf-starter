import { Heightfield } from '@constructive-3d/core';
import { clipRing, extent, scanline } from '../geometry.mjs';
import { openRing, ringArea } from '../meshes.mjs';

export const lerp = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

function clipDiagonal(ring, diagonal, sign) {
  const clipped = [];
  for (const [i, b] of ring.entries()) {
    const a = ring[(i + ring.length - 1) % ring.length];
    const distance = ([x, z]) => sign * (x - z - diagonal);
    const da = distance(a), db = distance(b);
    if ((da >= 0) !== (db >= 0)) clipped.push(lerp(a, b, da / (da - db)));
    if (db >= 0) clipped.push(b);
  }
  return openRing(clipped);
}

const normalizedGrids = new WeakMap();

export function nativeHeightGrid(field) {
  const grid = field?.grid ?? field;
  if (!ArrayBuffer.isView(grid?.heights) || grid.heights instanceof DataView) return grid;
  let normalized = normalizedGrids.get(grid);
  if (normalized?.source !== grid.heights) {
    normalized = { source: grid.heights, grid: { ...grid, heights: Array.from(grid.heights) } };
    normalizedGrids.set(grid, normalized);
  }
  return normalized.grid;
}

export function heightSampler(field) {
  const data = nativeHeightGrid(field);
  const grid = new Heightfield(data);
  const { spacing } = grid;
  const { columns, rows, heights, noData, nodata, extent: bounds, origin = bounds?.slice(0, 2),
    window: [leftCell, topCell, rightCell, bottomCell] = [0, 0, columns - 1, rows - 1] } = data;
  const gridPoint = point => point.map((n, i) => (n - origin[i]) / spacing[i]);
  const coordinate = (i, axis) => bounds && i === (axis ? rows : columns) - 1
    ? bounds[axis + 2] : origin[axis] + i * spacing[axis];
  const height = (x, z) => {
    const i = z * columns + x;
    return noData?.[i] || nodata?.[i] ? NaN : heights[i];
  };
  const sample = ([x, z]) => grid.sampleHeight(x, z);
  const xyz = ([x, z]) => [x, 0, z];

  function footprintBase(ring) {
    let min = Infinity;
    const visit = value => { if (Number.isFinite(value)) min = Math.min(min, value); };
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      for (const t of grid.segmentBreaks(xyz(a), xyz(b))) visit(sample(lerp(a, b, t)));
    }
    const gridRing = ring.map(gridPoint);
    const [, minZ, , maxZ] = extent(gridRing);
    for (let z = Math.max(topCell, Math.ceil(minZ)); z <= Math.min(bottomCell, Math.floor(maxZ)); z++) {
      for (const [left, right] of scanline([gridRing], z)) {
        for (let x = Math.max(leftCell, Math.ceil(left)); x <= Math.min(rightCell, Math.floor(right)); x++) {
          visit(sample([coordinate(x, 0), coordinate(z, 1)]));
        }
      }
    }
    return Number.isFinite(min) ? min : null;
  }

  function ribbonMesh(sections, offset) {
    const positions = [], indices = [];
    function clipTriangle(triangle) {
      const area = Math.abs(ringArea(triangle));
      if (area < 1e-12) return true;
      let covered = 0;
      const [, minZ, , maxZ] = extent(triangle);
      for (let z = Math.max(topCell, Math.floor(minZ)); z < Math.min(bottomCell, Math.ceil(maxZ)); z++) {
        const strip = clipRing(triangle, [leftCell, z, rightCell, z + 1]);
        if (!strip.length) continue;
        const [minX, , maxX] = extent(strip);
        for (let x = Math.floor(minX); x < Math.ceil(maxX); x++) {
          const cell = clipRing(strip, [x, z, x + 1, z + 1]);
          const near = height(x, z), far = height(x + 1, z + 1);
          if (!Number.isFinite(near) || !Number.isFinite(far)) continue;
          for (const sign of [-1, 1]) {
            const side = sign < 0 ? height(x, z + 1) : height(x + 1, z);
            if (!Number.isFinite(side)) continue;
            const polygon = clipDiagonal(cell, x - z, sign);
            const piece = Math.abs(ringArea(polygon));
            if (piece <= 1e-12) continue;
            covered += piece;
            const start = positions.length / 3;
            for (const [u, v] of polygon) {
              const a = u - x, b = v - z;
              const y = (1 - Math.max(a, b)) * near + Math.min(a, b) * far + Math.abs(a - b) * side;
              positions.push(origin[0] + u * spacing[0], y + offset, origin[1] + v * spacing[1]);
            }
            for (let i = 1; i + 1 < polygon.length; i++) indices.push(start, start + i, start + i + 1);
          }
        }
      }
      return Math.abs(area - covered) <= Math.max(1e-10, area * 1e-9);
    }
    const uv = sections.map(section => section.map(gridPoint));
    for (let i = 1; i < uv.length; i++) {
      const [a, b] = uv[i - 1], [c, d] = uv[i];
      if (!clipTriangle([a, b, c]) || !clipTriangle([b, d, c])) return null;
    }
    return indices.length ? { primitive: 'mesh', positions, indices } : null;
  }

  return { sample, sampleHeight: (x, z) => sample([x, z]), footprintBase, ribbonMesh };
}
