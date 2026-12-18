/**
 * The maps the sea and the fog are drawn from, made in the browser from public data when the
 * explorer starts: the land and the sea bed from Terrarium elevation tiles, the lakes from
 * DataSF's Water Bodies, then the water level everywhere, the swell (`surf.mjs`) and the
 * fog's reach (`karl.mjs`). They cover one square of the city, 16 km on a side, from the
 * Pacific to the bay and from Lake Merced to the Marin shore of the Golden Gate.
 *
 * The streamed city tiles draw the same ground from the same tiles, so the explorer also
 * asks this world to reshape each tile's terrain as it loads (`shape`): sandy shores get a
 * beach that slopes through sea level, and lakes get a bed under their water.
 */
import * as THREE from 'three';
import { readTerrarium } from '@constructive-3d/tiles';
import { terrariumUrl } from '../dem.mjs';
import { localProjection } from '../geometry.mjs';
import { loadDataSf } from '../sources.mjs';
import { Karl } from './karl.mjs';
import { Surf } from './surf.mjs';

/** The square, by its middle in longitude and latitude, its side in metres, and the samples across it (odd, for the quarters). */
export const seaWorldBox = Object.freeze({ centre: [-122.445, 37.770], side: 16000, n: 999, zoom: 13 });
/** The Golden Gate, past which the swell is cut off by rule. */
const goldenGate = [-122.4783, 37.8199];
/** Reservoirs in Water Bodies that are roofed, buried or empty, and so show no water. */
const covered = /^(Sunset|Summit|University Mound|Francisco St|Stanford Heights) Reservoir$/;
/** Below this a lake's bed is laid, under its surface. */
const LAKE_DEPTH = 2.5;

const DRY = -1000;

/** The sea, the lakes and the fog for a scene whose origin is `origin` (longitude, latitude). */
export async function buildSeaWorld({ origin, noise, signal = AbortSignal.timeout(90_000), readElevation = readTerrarium, readFeatures = loadDataSf }) {
  const projection = localProjection(origin), toScene = coordinate => projection.scene(projection.eastNorth(coordinate));
  const { side, n, zoom } = seaWorldBox, [cx, cz] = toScene(seaWorldBox.centre), half = side / 2, cell = side / (n - 1);
  const bounds = [cx - half, cz - half, cx + half, cz + half];
  const [lon, lat] = origin;
  // A read is limited to 24 tiles, so the square is read in four quarters that share the middle row and column.
  const m = (n + 1) / 2, quarter = (m - 1) * cell, h = new Float32Array(n * n);
  const [quarters, lakes] = await Promise.all([
    Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([qi, qj]) => {
      const x0 = bounds[0] + qi * quarter, z0 = bounds[1] + qj * quarter;
      const dem = await readElevation({ url: terrariumUrl, origin: { lon, lat, elevation: 0 }, zoom, maxTiles: 24,
        sceneBounds: [x0, z0, x0 + quarter, z0 + quarter], spacing: cell * (1 + 1e-9) }, { signal });
      return { qi, qj, dem };
    })),
    readFeatures('water-bodies', lonLatBox(projection, bounds), { signal }).catch(() => []),
  ]);
  for (const { qi, qj, dem: { grid, datum } } of quarters) {
    if (grid.columns !== m || grid.rows !== m) throw new Error(`Expected a ${m} by ${m} quarter, got ${grid.columns} by ${grid.rows}`);
    // Metres above sea level. Terrarium gives heights above the ground at the origin, which is its datum.
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) h[(qj * (m - 1) + j) * n + qi * (m - 1) + i] = grid.heights[j * m + i] + datum;
  }
  const level = new Float32Array(n * n).fill(DRY);
  // The sea: everything low enough that reaches the edge of the square through water.
  const queue = [];
  for (let i = 0; i < n; i++) for (const k of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (h[k] < 0.3 && level[k] === DRY) { level[k] = 0; queue.push(k); }
  while (queue.length) {
    const k = queue.pop(), i = k % n, j = (k - i) / n;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const m = jj * n + ii;
      if (level[m] === DRY && h[m] < 0.3) { level[m] = 0; queue.push(m); }
    }
  }
  const at = (x, z) => [(x - bounds[0]) / cell, (z - bounds[1]) / cell];
  const heightAt = (x, z) => sample(h, n, ...at(x, z));
  // The lakes: each at the height of its own shore, with a bed laid under it.
  const lakeLevel = new Float32Array(n * n).fill(DRY);
  for (const feature of lakes) {
    if (covered.test(feature.properties?.body_name ?? '')) continue;
    const polygons = feature.geometry?.type === 'Polygon' ? [feature.geometry.coordinates]
      : feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates : [];
    for (const rings of polygons) {
      const scene = rings.map(ring => ring.map(toScene));
      const shore = scene[0].map(([x, z]) => heightAt(x, z)).sort((a, b) => a - b);
      const surface = shore[Math.floor(shore.length / 2)];
      if (!(surface > 0.5)) continue;
      fillPolygon(scene, n, bounds[0], bounds[1], cell, k => {
        lakeLevel[k] = surface;
        level[k] = surface;
        h[k] = Math.min(h[k], surface - LAKE_DEPTH);
      });
    }
  }
  // The water is drawn a grid point past each shore so that it always meets the land. Round a lake the coarse terrain
  // can dip below the lake's level there, which would flood the bank; such a bank is raised to stand just clear of it.
  const bank = new Float32Array(n * n).fill(DRY);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i;
    if (lakeLevel[k] > DRY) continue;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) bank[k] = Math.max(bank[k], lakeLevel[k + b * n + a]);
    if (bank[k] > DRY) h[k] = Math.max(h[k], bank[k] + 0.3);
  }
  const beach = shapeBeaches(h, level, n);
  const sand = sandAt(h, level, beach, n), pier = piersAt(h, level, n);
  const surf = new Surf({ heights: h, n, side, centre: [cx, cz], gateX: toScene(goldenGate)[0] });
  const karl = new Karl(heightAt, { centre: [cx, cz], side }, noise.solid);
  return {
    centre: [cx, cz], side, n, heights: h, heightAt, surf, karl, sand, pier, level: levelTexture(level, n),
    /** The water's surface at a point in metres above the sea, or -Infinity where it is dry. */
    waterAt(x, z) {
      const [fx, fz] = at(x, z), i = Math.round(fx), j = Math.round(fz);
      if (i < 0 || j < 0 || i >= n || j >= n) return 0;
      const v = level[j * n + i];
      return v === DRY ? -Infinity : v;
    },
    /** Lowers or reshapes a streamed terrain tile (heights relative to `datum`) to agree with this world: beaches and lake beds. */
    shape(grid, datum) {
      const { columns: cols, rows: rws, extent: [minX, minZ, maxX, maxZ] } = grid;
      const dx = (maxX - minX) / (cols - 1), dz = (maxZ - minZ) / (rws - 1);
      for (let j = 0; j < rws; j++) for (let i = 0; i < cols; i++) {
        const [fx, fz] = at(minX + i * dx, minZ + j * dz);
        if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) continue;
        const k = Math.round(fz) * n + Math.round(fx), index = j * cols + i;
        if (lakeLevel[k] > DRY) grid.heights[index] = Math.min(grid.heights[index], lakeLevel[k] - LAKE_DEPTH - datum);
        else if (bank[k] > DRY) grid.heights[index] = Math.max(grid.heights[index], bank[k] + 0.3 - datum);
        else if (beach[k] > 0.02) grid.heights[index] += (sample(h, n, fx, fz) - datum - grid.heights[index]) * beach[k];
      }
      return grid;
    },
  };
}

function lonLatBox(projection, [minX, minZ, maxX, maxZ]) {
  const corners = [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]].map(corner => projection.wgs84(corner));
  return [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1])), Math.max(...corners.map(c => c[0])), Math.max(...corners.map(c => c[1]))];
}

function sample(field, n, fx, fz) {
  const x = Math.min(n - 1.001, Math.max(0, fx)), z = Math.min(n - 1.001, Math.max(0, fz));
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * n + i;
  return field[k] * (1 - u) * (1 - v) + field[k + 1] * u * (1 - v) + field[k + n] * (1 - u) * v + field[k + n + 1] * u * v;
}

/** Calls `fill` for every grid point inside the rings (the first is the outline, the rest are holes). */
function fillPolygon(rings, n, x0, z0, cell, fill) {
  const zs = rings[0].map(([, z]) => z), top = Math.max(0, Math.ceil((Math.min(...zs) - z0) / cell)), bottom = Math.min(n - 1, Math.floor((Math.max(...zs) - z0) / cell));
  for (let j = top; j <= bottom; j++) {
    const z = z0 + j * cell, cuts = [];
    for (const ring of rings) for (let a = 0; a < ring.length; a++) {
      const [ax, az] = ring[a], [bx, bz] = ring[(a + 1) % ring.length];
      if ((az <= z) !== (bz <= z)) cuts.push(ax + ((z - az) / (bz - az)) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      for (let i = Math.max(0, Math.ceil((cuts[c] - x0) / cell)); i <= Math.min(n - 1, Math.floor((cuts[c + 1] - x0) / cell)); i++) fill(j * n + i);
    }
  }
}

/**
 * Gives sandy shores a beach. Terrarium stops the land at the water's edge in a step, and a wave needs a slope to run
 * up. Here the land-or-sea answer is blurred across about 60 m either side of the coast, and wherever the shore is low and
 * the sea off it shallow, which is a beach and not a sea wall or a cliff, the height is pulled toward a slope that passes
 * through sea level where that blur is a half. Returns how far each point was pulled, 0 to 1, for the streamed tiles.
 */
function shapeBeaches(h, level, n) {
  const REACH = 5, PASSES = 4, RISE = 1.5, near = new Uint8Array(n * n), band = [], pull = new Float32Array(n * n);
  let edge = [];
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, sea = level[k] === 0;
    if ((level[k - 1] === 0) !== sea || (level[k + 1] === 0) !== sea || (level[k - n] === 0) !== sea || (level[k + n] === 0) !== sea) {
      near[k] = 1; edge.push(k); band.push(k);
    }
  }
  for (let d = 2; d <= REACH; d++) {
    const next = [];
    for (const k of edge) {
      const i = k % n, j = (k - i) / n;
      for (const m of [i > 1 && k - 1, i < n - 2 && k + 1, j > 1 && k - n, j < n - 2 && k + n]) if (m !== false && !near[m]) { near[m] = d; next.push(m); }
    }
    band.push(...next);
    edge = next;
  }
  const landward = Float32Array.from(level, value => value === 0 ? 0 : 1), pass = new Float32Array(band.length);
  for (let p = 0; p < PASSES; p++) {
    for (let b = 0; b < band.length; b++) {
      const k = band[b];
      pass[b] = (landward[k] * 4 + (landward[k - 1] + landward[k + 1] + landward[k - n] + landward[k + n]) * 2
        + landward[k - n - 1] + landward[k - n + 1] + landward[k + n - 1] + landward[k + n + 1]) / 16;
    }
    for (let b = 0; b < band.length; b++) landward[band[b]] = pass[b];
  }
  for (const k of band) {
    const s = landward[k], w0 = 1 - (2 * s - 1) ** 2;
    if (w0 < 0.02) continue;
    // A beach: low land behind, shallow water in front. A sea wall has deep water at its foot, a cliff high land on top.
    const i = k % n, j = (k - i) / n;
    let high = 0, deep = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
      const ii = Math.min(n - 1, Math.max(0, i + a)), jj = Math.min(n - 1, Math.max(0, j + b)), v = h[jj * n + ii];
      if (v > 12) high++;
      if (v < -6) deep++;
    }
    const sandy = Math.max(0, 1 - high / 6) * Math.max(0, 1 - deep / 8), w = w0 * sandy * sandy * (3 - 2 * sandy);
    if (w < 0.01) continue;
    h[k] += ((s - 0.5) * 2 * RISE - h[k]) * w;
    pull[k] = w;
    if (h[k] < 0) level[k] = 0;
  }
  return pull;
}

/**
 * How sandy each dry point is, 0 to 1: full within about a hundred metres of a beach, fading out by a hundred and fifty,
 * and only on low ground, so a beach stops at the foot of a cliff or a dune.
 */
function sandAt(h, level, beach, n) {
  const STEPS = 9, step = new Uint8Array(n * n).fill(255), sand = new Float32Array(n * n);
  let edge = [];
  // The beach band itself is sand on both sides of the water's edge: the finer terrain of the streamed tiles rises out of
  // the water a little differently, and wherever it does at a beach it must be sand.
  for (let k = 0; k < n * n; k++) if (beach[k] > 0.25) { step[k] = 0; edge.push(k); }
  for (let d = 1; d <= STEPS && edge.length; d++) {
    const next = [];
    for (const k of edge) {
      const i = k % n;
      for (const m of [i > 0 && k - 1, i < n - 1 && k + 1, k - n >= 0 && k - n, k + n < n * n && k + n]) {
        if (m === false || step[m] !== 255 || level[m] !== DRY || h[m] > 12) continue;
        step[m] = d;
        next.push(m);
      }
    }
    edge = next;
  }
  for (let k = 0; k < n * n; k++) if (step[k] !== 255) sand[k] = 1 - Math.max(0, Math.min(1, (step[k] - 6) / (STEPS - 6)));
  return sand;
}

/**
 * Where low land is mostly surrounded by water, it is a pier or a breakwater, which the terrain draws as a ridge of ground:
 * 1 there and 0 elsewhere, for the cover map to pave. A straight shore has less than half its surroundings in water.
 */
function piersAt(h, level, n) {
  const R = 3, pier = new Float32Array(n * n);
  for (let j = R; j < n - R; j++) for (let i = R; i < n - R; i++) {
    const k = j * n + i;
    if (level[k] !== DRY || h[k] > 6) continue;
    let wet = 0;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (level[k + b * n + a] !== DRY) wet++;
    if (wet >= 0.6 * (2 * R + 1) ** 2) pier[k] = 1;
  }
  return pier;
}

/** The water level as a texture, spread one grid point past every shore so that the water always reaches the land. */
function levelTexture(level, n) {
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    let v = level[k];
    if (v < -500) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const jj = j + b, ii = i + a;
      if (jj >= 0 && ii >= 0 && jj < n && ii < n && level[jj * n + ii] > v) v = level[jj * n + ii];
    }
    data[k] = v;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
