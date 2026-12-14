import { treeStyle } from '@sf-starter/street-trees';
import { mergeMeshes } from './characters/mesh.mjs';
import { clipRing, clipSegment, extent, scanline } from './geometry.mjs';

const sceneBounds = ([w, s, e, n]) => [w, -n, e, -s];
const inBounds = ([x, z], [w, s, e, n]) => x >= w && x <= e && z >= s && z <= n;
const mesh = (positions = [], indices = []) => ({ primitive: 'mesh', positions, indices });

function profile([x, z], rings, sides, yaw) {
  const geometry = mesh();
  const { positions, indices } = geometry;
  for (const [i, [height, radius]] of rings.entries()) {
    for (let j = 0; j < sides; j++) {
      const angle = yaw + j * Math.PI * 2 / sides;
      positions.push(x + Math.cos(angle) * radius, height, z + Math.sin(angle) * radius);
      if (i === rings.length - 1) continue;
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    const top = (rings.length - 1) * sides;
    indices.push(0, j, j + 1, top, top + j + 1, top + j);
  }
  return geometry;
}

const profiles = {
  round: [[0.34, 0.28], [0.51, 0.88], [0.73, 1], [0.91, 0.61], [1, 0.12]],
  spread: [[0.48, 0.27], [0.64, 0.82], [0.78, 1], [0.91, 0.72], [1, 0.25]],
  spire: [[0.3, 0.38], [0.43, 1], [0.66, 0.62], [0.88, 0.32], [1, 0.04]],
};

function fronds([x, z], height, radius, yaw) {
  const geometry = mesh();
  for (let i = 0; i < 8; i++) {
    const angle = yaw + i * Math.PI / 4;
    const dx = Math.cos(angle) * radius, dz = Math.sin(angle) * radius;
    const base = geometry.positions.length / 3;
    geometry.positions.push(x, height * 0.87, z,
      x + dx * 0.48, height, z + dz * 0.48,
      x + dx * 0.52 - dz * 0.18, height * 0.91, z + dz * 0.52 + dx * 0.18,
      x + dx * 0.52 + dz * 0.18, height * 0.91, z + dz * 0.52 - dx * 0.18,
      x + dx, height * 0.73, z + dz);
    for (const [a, b, c] of [[0, 1, 2], [0, 3, 1], [1, 4, 2], [1, 3, 4]]) {
      geometry.indices.push(base + a, base + b, base + c, base + a, base + c, base + b);
    }
  }
  return geometry;
}

export function buildInventoryTrees({ features }, { projection, bounds }) {
  const box = sceneBounds(bounds);
  const batches = new Map();
  function add(name, color, anchor, part) {
    const batch = batches.get(name) ?? { name, color, parts: [], terrainSolidParts: [] };
    batch.parts.push(part);
    batch.terrainSolidParts.push({ anchor, vertexCount: part.positions.length / 3 });
    batches.set(name, batch);
  }
  for (const { geometry, properties } of features) {
    if (geometry?.type !== 'Point' || geometry.coordinates.length < 2
      || !geometry.coordinates.slice(0, 2).every(Number.isFinite)) continue;
    const anchor = projection.scene(projection.eastNorth(geometry.coordinates));
    if (!inBounds(anchor, box)) continue;
    const { group, color, shape, radius, height, yaw } = treeStyle(properties);
    const palm = shape === 'palm';
    const trunkTop = height * (palm ? 0.89 : 0.55);
    const trunkRadius = Math.max(0.1, radius * (palm ? 0.09 : 0.07));
    add('trunks', '#766150', anchor, profile(anchor, [[0, trunkRadius], [trunkTop, trunkRadius * 0.65]], 5, yaw));
    const crown = palm ? fronds(anchor, height, radius, yaw)
      : profile(anchor, profiles[shape].map(([y, r]) => [y * height, r * radius]), 7, yaw);
    add(`crown-${group}`, color, anchor, crown);
  }
  return [...batches.values()].map(({ parts, ...batch }) => ({ ...batch, geometry: mergeMeshes(parts) }));
}

const glyphs = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553',
  H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57555', N: '57775',
  O: '25552', P: '65644', Q: '25573', R: '65655', S: '34216', T: '72222', U: '55557',
  V: '55552', W: '55575', X: '55255', Y: '55222', Z: '71247', '-': '00700',
};

function quad(geometry, corners, y) {
  const base = geometry.positions.length / 3;
  for (const [x, z] of corners) geometry.positions.push(x, y, z);
  geometry.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function rect(geometry, x, z, w, d, y) {
  quad(geometry, [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], y);
}

function labelMeshes(name, rings, box) {
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const label = name.toUpperCase();
  const pixel = 2.35;
  const width = (4 * label.length - 1) * pixel;
  const [minX, minZ, maxX, maxZ] = extent(rings[0]);
  const midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2;
  const margin = 5;
  const candidates = [0, -0.15, 0.15, -0.3, 0.3].flatMap(t => {
    const z = midZ + t * (maxZ - minZ);
    return scanline(rings, z).flatMap(([a, b]) => {
      const left = Math.max(a, box[0]) + width / 2 + margin;
      const right = Math.min(b, box[2]) - width / 2 - margin;
      return left <= right && z >= box[1] + 12 && z <= box[3] - 12
        ? [[Math.max(left, Math.min(right, midX)), z]] : [];
    });
  });
  const anchor = candidates.sort(([ax, az], [bx, bz]) =>
    Math.hypot(ax - midX, az - midZ) - Math.hypot(bx - midX, bz - midZ))[0];
  if (!id || !anchor) return [];
  const [x, z] = anchor;
  const left = x - width / 2, top = z - pixel * 2.5, y = 28;
  const text = mesh(), plate = mesh();
  for (const [i, char] of [...label].entries()) {
    for (const [row, mask] of [...(glyphs[char] ?? '')].entries()) for (let col = 0; col < 3; col++) {
      if (Number(mask) & (4 >> col)) rect(text, left + (4 * i + col) * pixel, top + row * pixel, pixel, pixel, y + 0.05);
    }
  }
  if (!text.indices.length) return [];
  rect(plate, left - margin, top - 3, width + 2 * margin, 5 * pixel + 6, y);
  return [
    { name: `label-${id}`, geometry: text, color: '#ffe7ab', emission: { strength: 0.4 }, terrainSolidAnchor: anchor },
    { name: `plate-${id}`, geometry: plate, color: '#31383c', terrainSolidAnchor: anchor },
  ];
}

export function buildNeighborhoodGuides({ features }, { projection, bounds }, { nameField = 'name' } = {}) {
  const box = sceneBounds(bounds), outline = mesh(), segments = new Set(), labels = [];
  for (const { geometry, properties } of features) {
    const polys = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
    const visible = [];
    for (const polygon of polys) {
      const rings = polygon.map(ring => ring.map(point => projection.scene(projection.eastNorth(point))));
      const clipped = rings.map(ring => clipRing(ring, box));
      if (clipped[0]?.length >= 3) visible.push([clipped[0], ...clipped.slice(1).filter(ring => ring.length >= 3)]);
      for (const ring of rings) for (let i = 1; i < ring.length; i++) {
        const line = clipSegment(ring[i - 1], ring[i], box);
        if (!line) continue;
        const key = line.map(point => point.map(v => v.toFixed(2)).join(',')).sort().join(';');
        if (segments.has(key)) continue;
        segments.add(key);
        const [[x, z], [tx, tz]] = line;
        const length = Math.hypot(tx - x, tz - z);
        if (length < 0.05) continue;
        const dx = (z - tz) / length * 1.6, dz = (tx - x) / length * 1.6;
        quad(outline, [[x - dx, z - dz], [tx - dx, tz - dz], [tx + dx, tz + dz], [x + dx, z + dz]], 1.4);
      }
    }
    const label = properties?.[nameField];
    if (typeof label === 'string') {
      const best = visible.map(rings => labelMeshes(label, rings, box)).find(meshes => meshes.length);
      if (best) labels.push(...best);
    }
  }
  return [...(outline.indices.length ? [{ name: 'neighborhood-borders', geometry: outline,
    color: '#e6cf99', terrainTopM: 1.4 }] : []), ...labels];
}
