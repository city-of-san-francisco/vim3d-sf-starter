import Martini from '@mapbox/martini';
import { mapFrame } from './map-graph.mjs';

const noiseClasses = new Set([7, 18]);
const groundClass = 2;

function fillHoles(heights, size) {
  for (let pass = 0; pass < size && heights.some(Number.isNaN); pass++) {
    const source = heights.slice();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const i = row * size + col;
        if (!Number.isNaN(source[i])) continue;
        let sum = 0, count = 0;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const r = row + dr, c = col + dc;
          if (r < 0 || c < 0 || r >= size || c >= size || Number.isNaN(source[r * size + c])) continue;
          sum += source[r * size + c];
          count++;
        }
        if (count) heights[i] = sum / count;
      }
    }
  }
  return heights;
}

function median3(heights, size) {
  const output = heights.slice();
  const window = [];
  for (let row = 1; row < size - 1; row++) {
    for (let col = 1; col < size - 1; col++) {
      window.length = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) window.push(heights[(row + dr) * size + col + dc]);
      output[row * size + col] = window.sort((a, b) => a - b)[4];
    }
  }
  return output;
}

// Rasterizes classified LiDAR returns onto a (2^k + 1)² grid: the surface is the highest non-noise return per cell,
// the grade is the mean ground return with buildings filled in from the surrounding ground.
export function lidarGrids(points, { projection, bounds: [w, s, e, n], gridSize = 257 }) {
  const cellM = Math.max(e - w, n - s) / (gridSize - 1);
  const surface = new Float32Array(gridSize * gridSize).fill(Number.NaN);
  const groundSum = new Float64Array(gridSize * gridSize), groundCount = new Uint32Array(gridSize * gridSize);
  for (let i = 0; i < points.count; i++) {
    const classification = points.classification[i];
    if (noiseClasses.has(classification)) continue;
    const [east, north] = projection.eastNorth([points.lon[i], points.lat[i]]);
    const col = Math.round((east - w) / cellM), row = Math.round((n - north) / cellM);
    if (col < 0 || row < 0 || col >= gridSize || row >= gridSize) continue;
    const cell = row * gridSize + col, z = points.z[i];
    if (!(surface[cell] >= z)) surface[cell] = z;
    if (classification === groundClass) {
      groundSum[cell] += z;
      groundCount[cell]++;
    }
  }
  const grade = Float32Array.from(groundSum, (sum, i) => groundCount[i] ? sum / groundCount[i] : Number.NaN);
  return { cellM, gridSize, surface: median3(fillHoles(surface, gridSize), gridSize), grade: fillHoles(grade, gridSize) };
}

function meshPart(positions, uvs) {
  const vertices = new Map();
  const part = { primitive: 'mesh', positions: [], indices: [], ...(uvs && { uvs: [] }) };
  return {
    part,
    add(ids) {
      for (const id of ids) {
        if (!vertices.has(id)) {
          vertices.set(id, part.positions.length / 3);
          part.positions.push(positions[3 * id], positions[3 * id + 1], positions[3 * id + 2]);
          if (uvs) part.uvs.push(uvs[2 * id], uvs[2 * id + 1]);
        }
        part.indices.push(vertices.get(id));
      }
    },
  };
}

// Decimates the LiDAR surface into an RTIN mesh with heights above grade, then splits it into imagery-draped
// roofs and ground and untextured walls so steep faces do not smear aerial pixels.
export function lidarSurface(points, imagery, settings) {
  const { name = 'lidar-surface', maxErrorM = 0.25, minWallSlope = 0.6, offsetM = 0.08, wallColor = '#d9d2c3',
    gridSize = 257, assetPath } = settings;
  const frame = mapFrame(settings);
  const [w, s, e, n] = frame.bounds;
  const { cellM, surface, grade } = lidarGrids(points, { ...frame, gridSize });
  const spanCols = Math.floor((e - w) / cellM + 1e-6), spanRows = Math.floor((n - s) / cellM + 1e-6);
  const inside = id => vertices[2 * id] <= spanCols && vertices[2 * id + 1] <= spanRows;
  const floor = surface.reduce((min, z) => Math.min(min, z), Infinity) - 1000;
  // Cells past the crop sink into a pit so the RTIN refines along the crop edge instead of bridging over it.
  const tile = new Martini(gridSize).createTile(surface.map((z, cell) =>
    cell % gridSize <= spanCols && Math.floor(cell / gridSize) <= spanRows ? z : floor));
  const { vertices, triangles } = tile.getMesh(maxErrorM);
  const count = vertices.length / 2;
  const positions = new Float64Array(count * 3), uvs = new Float64Array(count * 2);
  const [iw, is, ie, inorth] = imagery?.bounds ?? [w, s, e, n];
  for (let i = 0; i < count; i++) {
    const col = vertices[2 * i], row = vertices[2 * i + 1], cell = row * gridSize + col;
    const east = w + col * cellM, north = n - row * cellM;
    positions.set([east, Math.max(0, surface[cell] - grade[cell]) + offsetM, -north], 3 * i);
    const clamp = value => Math.min(1, Math.max(0, value));
    uvs.set([clamp((east - iw) / (ie - iw)), clamp((north - is) / (inorth - is))], 2 * i);
  }
  const drape = meshPart(positions, uvs), walls = meshPart(positions);
  for (let i = 0; i < triangles.length; i += 3) {
    let ids = [triangles[i], triangles[i + 1], triangles[i + 2]];
    if (!ids.every(inside)) continue;
    const [a, b, c] = ids.map(id => positions.subarray(3 * id, 3 * id + 3));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const up = normal[1] / Math.hypot(...normal);
    if (up < 0) ids = [ids[0], ids[2], ids[1]];
    (Math.abs(up) >= minWallSlope ? drape : walls).add(ids);
  }
  const placement = { terrainVertexGrade: true };
  return [
    { name: `${name}--drape`, geometry: drape.part, color: '#ffffff', ...placement,
      ...(imagery && { imagery: { path: assetPath, png: imagery.png } }), roughness: 1, metalness: 0 },
    { name: `${name}--walls`, geometry: walls.part, color: wallColor, ...placement, roughness: 1, metalness: 0 },
  ].filter(mesh => mesh.geometry.indices.length);
}
