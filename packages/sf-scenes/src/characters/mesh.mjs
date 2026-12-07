const DEG = Math.PI / 180;

export function mat4Identity() {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

export function mat4Multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4 + 0] * b[0 * 4 + c] +
        a[r * 4 + 1] * b[1 * 4 + c] +
        a[r * 4 + 2] * b[2 * 4 + c] +
        a[r * 4 + 3] * b[3 * 4 + c];
    }
  }
  return out;
}

export function mat4Translate(x, y, z) {
  return [
    1, 0, 0, x,
    0, 1, 0, y,
    0, 0, 1, z,
    0, 0, 0, 1,
  ];
}

export function mat4Scale(sx, sy, sz) {
  return [
    sx, 0, 0, 0,
    0, sy, 0, 0,
    0, 0, sz, 0,
    0, 0, 0, 1,
  ];
}

export function mat4RotateX(deg) {
  const rad = deg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    1, 0, 0, 0,
    0, c, -s, 0,
    0, s, c, 0,
    0, 0, 0, 1,
  ];
}

export function mat4RotateY(deg) {
  const rad = deg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    c, 0, s, 0,
    0, 1, 0, 0,
    -s, 0, c, 0,
    0, 0, 0, 1,
  ];
}

export function mat4RotateZ(deg) {
  const rad = deg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    c, -s, 0, 0,
    s, c, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

export function mat4FromTRS({ translate = [0, 0, 0], rotate = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  let m = mat4Translate(translate[0], translate[1], translate[2]);
  if (rotate[1]) m = mat4Multiply(m, mat4RotateY(rotate[1]));
  if (rotate[0]) m = mat4Multiply(m, mat4RotateX(rotate[0]));
  if (rotate[2]) m = mat4Multiply(m, mat4RotateZ(rotate[2]));
  if (scale[0] !== 1 || scale[1] !== 1 || scale[2] !== 1) {
    m = mat4Multiply(m, mat4Scale(scale[0], scale[1], scale[2]));
  }
  return m;
}

function mat4Det3(m) {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[1] * (m[4] * m[10] - m[6] * m[8]) +
    m[2] * (m[4] * m[9] - m[5] * m[8])
  );
}

export function applyMat4(mesh, m) {
  const src = mesh.positions;
  const positions = new Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i];
    const y = src[i + 1];
    const z = src[i + 2];
    positions[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
    positions[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    positions[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  }
  const flip = mat4Det3(m) < 0;
  const indices = flip
    ? mesh.indices.map((_, i, arr) => arr[i - (i % 3) + (i % 3 === 0 ? 0 : i % 3 === 1 ? 2 : 1)])
    : [...mesh.indices];
  const out = { primitive: 'mesh', positions, indices };
  if (mesh.uvs) out.uvs = [...mesh.uvs];
  if (mesh.colors) out.colors = [...mesh.colors];
  return out;
}

export function transformMesh(mesh, trs) {
  return applyMat4(mesh, mat4FromTRS(trs));
}

export function mergeMeshes(meshes) {
  const positions = [];
  const indices = [];
  const uvs = [];
  let hasUvs = false;
  for (const mesh of meshes) {
    if (!mesh || !mesh.indices.length) continue;
    if (mesh.uvs) hasUvs = true;
  }
  for (const mesh of meshes) {
    if (!mesh || !mesh.indices.length) continue;
    const offset = positions.length / 3;
    const vertCount = mesh.positions.length / 3;
    for (let i = 0; i < mesh.positions.length; i++) positions.push(mesh.positions[i]);
    for (let i = 0; i < mesh.indices.length; i++) indices.push(mesh.indices[i] + offset);
    if (hasUvs) {
      if (mesh.uvs && mesh.uvs.length === vertCount * 2) {
        for (let i = 0; i < mesh.uvs.length; i++) uvs.push(mesh.uvs[i]);
      } else {
        for (let i = 0; i < vertCount; i++) uvs.push(0.5, 0.5);
      }
    }
  }
  return hasUvs ? { primitive: 'mesh', positions, indices, uvs } : { primitive: 'mesh', positions, indices };
}

/**
 * Bakes period-authentic early-2000s PS2 directional + hemisphere vertex lighting
 * into `mesh.colors` (linear RGB triples, one per vertex).
 */
export function bakeVertexLighting(mesh, { baseY = 0, heightM = 1.75, strength = 1 } = {}) {
  const { positions, indices } = mesh;
  const vertCount = positions.length / 3;
  const nx = new Float32Array(vertCount);
  const ny = new Float32Array(vertCount);
  const nz = new Float32Array(vertCount);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    nx[ia] += fx; ny[ia] += fy; nz[ia] += fz;
    nx[ib] += fx; ny[ib] += fy; nz[ib] += fz;
    nx[ic] += fx; ny[ic] += fy; nz[ic] += fz;
  }

  // Warm late-afternoon GTA key light + cool underside ambient fill
  const kx = 0.42, ky = 0.74, kz = 0.52;
  const colors = new Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    const len = Math.hypot(nx[i], ny[i], nz[i]) || 1;
    const vx = nx[i] / len, vy = ny[i] / len, vz = nz[i] / len;
    const key = Math.max(0, vx * kx + vy * ky + vz * kz);
    const hemi = 0.5 + 0.5 * vy;
    const hNorm = Math.max(0, Math.min(1, (positions[i * 3 + 1] - baseY) / Math.max(0.1, heightM)));
    const verticalAO = 0.8 + 0.22 * Math.pow(hNorm, 0.55);
    const rawShade = (0.62 + 0.22 * hemi + 0.16 * key) * verticalAO;
    const shade = 1 + (rawShade - 1) * strength;
    const warm = (key - 0.35) * 0.08 * strength;
    colors[i * 3] = Math.max(0.42, Math.min(1, shade + warm));
    colors[i * 3 + 1] = Math.max(0.42, Math.min(1, shade + warm * 0.35));
    colors[i * 3 + 2] = Math.max(0.42, Math.min(1, shade - warm * 0.9));
  }
  return { ...mesh, colors };
}

/**
 * Generates an N-sided ring in the XZ plane ordered with increasing angle
 * (x = rx*cos(a), z = rz*sin(a)).
 */
export function regularRing(rx, rz, sides = 6, phaseDeg = 0, offsetX = 0, offsetZ = 0) {
  const phase = phaseDeg * DEG;
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const angle = phase + (2 * Math.PI * i) / sides;
    ring.push([offsetX + rx * Math.cos(angle), offsetZ + rz * Math.sin(angle)]);
  }
  return ring;
}

/**
 * Generates an 8-vertex chamfered rectangle in XZ for crisp PS1-style bevels,
 * ordered consistently with regularRing (increasing angle from +X toward +Z).
 */
export function chamferedRectRing(rx, rz, chamfer = 0.25, offsetX = 0, offsetZ = 0) {
  const cx = rx * (1 - chamfer);
  const cz = rz * (1 - chamfer);
  return [
    [offsetX + rx, offsetZ + cz],
    [offsetX + cx, offsetZ + rz],
    [offsetX - cx, offsetZ + rz],
    [offsetX - rx, offsetZ + cz],
    [offsetX - rx, offsetZ - cz],
    [offsetX - cx, offsetZ - rz],
    [offsetX + cx, offsetZ - rz],
    [offsetX + rx, offsetZ - cz],
  ];
}

/**
 * Lofts a sequence of XZ rings at increasing Y elevations into a watertight,
 * flat-shaded mesh with strictly outward-facing CCW triangles and seam-safe cylindrical UVs
 * (+Z centered at u=0.5, -Z at the u=0/1 seam, v in [0, 1] from bottom to top).
 */
export function loftRings(sections, { capBottom = true, capTop = true } = {}) {
  if (sections.length < 2) throw new Error('loftRings requires at least 2 sections');
  const sides = sections[0].ring.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  const yMin = sections[0].y;
  const ySpan = Math.max(1e-6, sections[sections.length - 1].y - yMin);

  // Compute ring centers for cylindrical UV angle mapping (+Z -> u=0.5, -Z -> seam)
  const ringCenters = sections.map(({ ring }) => [
    ring.reduce((sum, [x]) => sum + x, 0) / sides,
    ring.reduce((sum, [, z]) => sum + z, 0) / sides,
  ]);
  const ringU = (x, z, cx, cz) => 0.5 + Math.atan2(x - cx, z - cz) / (2 * Math.PI);

  // Emit each side quad with seam-safe UVs so triangles crossing -Z never wrap backwards
  for (let s = 0; s < sections.length - 1; s++) {
    const secA = sections[s];
    const secB = sections[s + 1];
    if (secA.ring.length !== sides || secB.ring.length !== sides) {
      throw new Error('All loftRings sections must have the same vertex count');
    }
    const vA = (secA.y - yMin) / ySpan;
    const vB = (secB.y - yMin) / ySpan;
    const [cxA, czA] = ringCenters[s];
    const [cxB, czB] = ringCenters[s + 1];

    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const [ax0, az0] = secA.ring[i];
      const [ax1, az1] = secA.ring[next];
      const [bx0, bz0] = secB.ring[i];
      const [bx1, bz1] = secB.ring[next];

      let ua0 = ringU(ax0, az0, cxA, czA);
      let ua1 = ringU(ax1, az1, cxA, czA);
      let ub0 = ringU(bx0, bz0, cxB, czB);
      let ub1 = ringU(bx1, bz1, cxB, czB);
      const uMax = Math.max(ua0, ua1, ub0, ub1);
      const uMin = Math.min(ua0, ua1, ub0, ub1);
      if (uMax - uMin > 0.5) {
        if (ua0 < 0.5) ua0 += 1;
        if (ua1 < 0.5) ua1 += 1;
        if (ub0 < 0.5) ub0 += 1;
        if (ub1 < 0.5) ub1 += 1;
      }

      const base = positions.length / 3;
      positions.push(
        ax0, secA.y, az0,
        ax1, secA.y, az1,
        bx0, secB.y, bz0,
        bx1, secB.y, bz1,
      );
      uvs.push(ua0, vA, ua1, vA, ub0, vB, ub1, vB);
      // Increasing angle in XZ goes +X -> +Z, so (a0, b0, a1) faces outward.
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  if (capBottom) {
    const { y, ring } = sections[0];
    const [cx, cz] = ringCenters[0];
    const center = positions.length / 3;
    positions.push(cx, y, cz);
    uvs.push(0.5, 0.02);
    const ringStart = positions.length / 3;
    for (const [x, z] of ring) {
      positions.push(x, y, z);
      uvs.push(ringU(x, z, cx, cz), 0.02);
    }
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      indices.push(center, ringStart + i, ringStart + next);
    }
  }

  if (capTop) {
    const last = sections.length - 1;
    const { y, ring } = sections[last];
    const [cx, cz] = ringCenters[last];
    const center = positions.length / 3;
    positions.push(cx, y, cz);
    uvs.push(0.5, 0.98);
    const ringStart = positions.length / 3;
    for (const [x, z] of ring) {
      positions.push(x, y, z);
      uvs.push(ringU(x, z, cx, cz), 0.98);
    }
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      indices.push(center, ringStart + next, ringStart + i);
    }
  }

  return { primitive: 'mesh', positions, indices, uvs };
}

/**
 * Builds a crisp low-poly box (or chamfered box) centered in X/Z,
 * with Y anchored at 'bottom' (0..h), 'top' (-h..0), or 'center' (-h/2..h/2).
 */
export function facetedBox(width, height, depth, { origin = 'center', chamfer = 0 } = {}) {
  const y0 = origin === 'bottom' ? 0 : origin === 'top' ? -height : -height / 2;
  const y1 = y0 + height;
  const rx = width / 2;
  const rz = depth / 2;
  const ring = chamfer > 0
    ? chamferedRectRing(rx, rz, chamfer)
    : [
        [rx, rz],
        [-rx, rz],
        [-rx, -rz],
        [rx, -rz],
      ];
  return loftRings([
    { y: y0, ring },
    { y: y1, ring },
  ]);
}

/**
 * Builds a low-poly tapered prism (4, 6, or 8 sides) along Y.
 */
export function facetedPrism(rxBottom, rzBottom, rxTop, rzTop, height, {
  sides = 6,
  origin = 'bottom',
  phaseDeg = 0,
  chamfer = 0,
} = {}) {
  const y0 = origin === 'bottom' ? 0 : origin === 'top' ? -height : -height / 2;
  const y1 = y0 + height;
  const makeRing = (rx, rz) => (chamfer > 0
    ? chamferedRectRing(rx, rz, chamfer)
    : regularRing(rx, rz, sides, phaseDeg));
  return loftRings([
    { y: y0, ring: makeRing(rxBottom, rzBottom) },
    { y: y1, ring: makeRing(rxTop, rzTop) },
  ]);
}

/**
 * Builds a low-poly faceted dome or full ellipsoid with crisp flat triangles.
 * Use startPitch/endPitch in [0, PI] (0 = top +Y, PI/2 = equator, PI = bottom -Y).
 */
export function facetedDome(rx, ry, rz, {
  sides = 8,
  bands = 3,
  endPitch = Math.PI / 2,
  capBottom = true,
  phaseDeg = 0,
} = {}) {
  const sections = [];
  for (let b = 0; b <= bands; b++) {
    const pitch = endPitch * (1 - b / bands);
    const scale = Math.max(0.02, Math.sin(pitch));
    const y = ry * Math.cos(pitch);
    sections.push({
      y,
      ring: regularRing(rx * scale, rz * scale, sides, phaseDeg),
    });
  }
  // sections goes from bottom (b=0, pitch=endPitch) to top (b=bands, pitch=0)
  return loftRings(sections, { capBottom, capTop: true });
}

/**
 * Signed volume of a closed triangle mesh; positive means outward CCW winding.
 */
export function signedMeshVolume(mesh) {
  const { positions, indices } = mesh;
  let vol6 = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return vol6 / 6;
}

export function triangleCount(mesh) {
  return mesh.indices.length / 3;
}
