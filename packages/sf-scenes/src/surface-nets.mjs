const edges = Array.from({ length: 8 }, (_, i) => [1, 2, 4].filter(bit => !(i & bit))
  .map(bit => [i, i | bit])).flat();

function resolveAmbiguities(samples, nx, ny, nz, corners, stride) {
  let changed;
  const outside = i => { samples[i] = Math.abs(samples[i]); changed = true; };
  do {
    changed = false;
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const i = x + nx * (y + ny * z);
      for (let axis = 0; axis < 3; axis++) {
        const b = i + stride[(axis + 1) % 3], c = i + stride[(axis + 2) % 3], d = b + c - i;
        if (samples[i] < 0 && samples[d] < 0 && samples[b] >= 0 && samples[c] >= 0) {
          outside(samples[i] > samples[d] ? i : d);
        } else if (samples[b] < 0 && samples[c] < 0 && samples[i] >= 0 && samples[d] >= 0) {
          outside(samples[b] > samples[c] ? b : c);
        }
      }
      for (let a = 0; a < 4; a++) {
        const b = 7 ^ a;
        const ai = i + corners[a], bi = i + corners[b];
        if (samples[ai] < 0 && samples[bi] < 0
            && corners.every((offset, j) => j === a || j === b || samples[i + offset] >= 0)) {
          outside(samples[ai] > samples[bi] ? ai : bi);
        } else if (samples[ai] >= 0 && samples[bi] >= 0
            && corners.every((offset, j) => j === a || j === b || samples[i + offset] < 0)) {
          const nearest = [1, 2, 4].map(bit => i + corners[a ^ bit]);
          outside(nearest.reduce((best, j) => samples[j] > samples[best] ? j : best));
        }
      }
    }
  } while (changed);
}

function keepLargestInterior(samples, stride) {
  const seen = new Uint8Array(samples.length);
  let largest = [];
  for (let start = 0; start < samples.length; start++) {
    if (samples[start] >= 0 || seen[start]) continue;
    const component = [start];
    seen[start] = 1;
    for (let i = 0; i < component.length; i++) for (const s of stride) {
      for (const j of [component[i] - s, component[i] + s]) {
        if (samples[j] < 0 && !seen[j]) {
          seen[j] = 1;
          component.push(j);
        }
      }
    }
    const discard = component.length > largest.length ? largest : component;
    for (const i of discard) samples[i] = -samples[i];
    if (discard === largest) largest = component;
  }
}

export function surfaceNets(field, min, max, step) {
  const [nx, ny, nz] = max.map((n, i) => Math.ceil((n - min[i]) / step) + 1);
  const stride = [1, nx, nx * ny];
  const size = nx * ny * nz;
  const samples = new Float64Array(size);
  const cells = new Int32Array(size).fill(-1);
  const corners = Array.from({ length: 8 }, (_, i) => stride.reduce((sum, s, axis) => sum + (i >> axis & 1) * s, 0));
  const positions = [], indices = [];
  const [x0, y0, z0] = min;
  for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    samples[i] = field(x0 + x * step, y0 + y * step, z0 + z * step);
  }
  // A dual vertex represents one sheet per cell. Resolve diagonal contacts
  // and discard sub-grid fragments before emitting the shared vertices.
  resolveAmbiguities(samples, nx, ny, nz, corners, stride);
  keepLargestInterior(samples, stride);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = x + nx * (y + ny * z);
    let mask = 0;
    for (let j = 0; j < 8; j++) if (samples[i + corners[j]] < 0) mask |= 1 << j;
    if (mask === 0 || mask === 255) continue;
    let count = 0, dx = 0, dy = 0, dz = 0;
    for (const [a, b] of edges) {
      if ((mask >> a & 1) === (mask >> b & 1)) continue;
      const fa = samples[i + corners[a]], fb = samples[i + corners[b]];
      const t = fa / (fa - fb);
      dx += (a & 1) + ((b & 1) - (a & 1)) * t;
      dy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t;
      dz += (a >> 2 & 1) + ((b >> 2 & 1) - (a >> 2 & 1)) * t;
      count++;
    }
    const a = cells[i] = positions.length / 3;
    positions.push(x0 + (x + dx / count) * step, y0 + (y + dy / count) * step, z0 + (z + dz / count) * step);
    for (let axis = 0; axis < 3; axis++) {
      if ((mask & 1) === (mask >> (1 << axis) & 1)) continue;
      const u = stride[(axis + 1) % 3], v = stride[(axis + 2) % 3];
      const [b, c, d] = [cells[i - u], cells[i - u - v], cells[i - v]];
      if (mask & 1) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }
  return { primitive: 'mesh', positions, indices };
}
