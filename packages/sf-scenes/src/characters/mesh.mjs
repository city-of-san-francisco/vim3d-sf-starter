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
  return { primitive: 'mesh', positions, indices };
}

export function transformMesh(mesh, trs) {
  return applyMat4(mesh, mat4FromTRS(trs));
}

export function mergeMeshes(meshes) {
  const positions = [];
  const indices = [];
  for (const mesh of meshes) {
    if (!mesh || !mesh.indices.length) continue;
    const offset = positions.length / 3;
    for (let i = 0; i < mesh.positions.length; i++) positions.push(mesh.positions[i]);
    for (let i = 0; i < mesh.indices.length; i++) indices.push(mesh.indices[i] + offset);
  }
  return { primitive: 'mesh', positions, indices };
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
 * flat-shaded mesh with strictly outward-facing CCW triangles.
 */
export function loftRings(sections, { capBottom = true, capTop = true } = {}) {
  if (sections.length < 2) throw new Error('loftRings requires at least 2 sections');
  const sides = sections[0].ring.length;
  const positions = [];
  const indices = [];

  for (const { y, ring } of sections) {
    if (ring.length !== sides) throw new Error('All loftRings sections must have the same vertex count');
    for (const [x, z] of ring) positions.push(x, y, z);
  }

  for (let s = 0; s < sections.length - 1; s++) {
    const rowA = s * sides;
    const rowB = (s + 1) * sides;
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const a0 = rowA + i;
      const a1 = rowA + next;
      const b0 = rowB + i;
      const b1 = rowB + next;
      // Increasing angle in XZ goes +X -> +Z, so (a0, b0, a1) faces outward.
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }

  if (capBottom) {
    const { y, ring } = sections[0];
    const cx = ring.reduce((sum, [x]) => sum + x, 0) / sides;
    const cz = ring.reduce((sum, [, z]) => sum + z, 0) / sides;
    const center = positions.length / 3;
    positions.push(cx, y, cz);
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      indices.push(center, i, next);
    }
  }

  if (capTop) {
    const last = sections.length - 1;
    const { y, ring } = sections[last];
    const cx = ring.reduce((sum, [x]) => sum + x, 0) / sides;
    const cz = ring.reduce((sum, [, z]) => sum + z, 0) / sides;
    const center = positions.length / 3;
    positions.push(cx, y, cz);
    const row = last * sides;
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      indices.push(center, row + next, row + i);
    }
  }

  return { primitive: 'mesh', positions, indices };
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
