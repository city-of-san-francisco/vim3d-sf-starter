import district from '../districts/frontier-tower.json' with { type: 'json' };
import { ringArea } from './meshes.mjs';

export const frontierTowerAnchor = [-122.409925, 37.78218];
const { position: start, travel: { end } } = district.cameras.district;
const drive = [end[0] - start[0], end[2] - start[2]];
const dot = ([x, z], [u, v]) => x * u + z * v;

function walls(ring) {
  const direction = Math.sign(ringArea(ring));
  return ring.map(([x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    const width = Math.hypot(nx - x, nz - z);
    const [dx, dz] = [(nx - x) / width, (nz - z) / width];
    const normal = [direction * dz, -direction * dx];
    return {
      width, normal, reverseWinding: direction > 0,
      distance: ([px, pz]) => dot([px - x, pz - z], normal),
      point: (u, y, offset) => [x + u * dx + offset * normal[0], y, z + u * dz + offset * normal[1]],
    };
  });
}

function panel(suffix, color, wall, shapes, offset) {
  const positions = [], indices = [];
  for (const shape of shapes) {
    const first = positions.length / 3;
    positions.push(...shape.flatMap(([x, y]) => wall.point(x, y, offset)));
    for (let i = 1; i < shape.length - 1; i++) {
      if (wall.reverseWinding) indices.push(first, first + i + 1, first + i);
      else indices.push(first, first + i, first + i + 1);
    }
  }
  return { suffix, color, geometry: { primitive: 'mesh', positions, indices } };
}

const rectangle = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function sunshine(wall, base, height) {
  const radius = Math.min(wall.width * 0.46, height * 0.25);
  const centerY = base + height * 0.7;
  const polar = (angle, r, dx = 0, dy = 0) =>
    [wall.width / 2 + (dx + r * Math.cos(angle)) * radius, centerY + (dy + r * Math.sin(angle)) * radius];
  const disk = (r, dx = 0, dy = 0) =>
    Array.from({ length: 64 }, (_, i) => polar(i * Math.PI / 32, r, dx, dy));
  const rays = [[], [], []];
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI / 7;
    const reach = [0.90, 0.82, 1.0, 0.86, 0.98][i % 5];
    rays[i % rays.length].push([
      polar(angle - 0.15, 0.56), polar(angle + 0.035, reach * 0.88),
      polar(angle + 0.15, reach), polar(angle + 0.03, 0.56),
    ]);
  }
  return [
    ...rays.map((shapes, i) => panel(`ray-${i + 1}`, ['#f86628', '#ffc744', '#ff9a23'][i], wall, shapes, 0.04)),
    panel('sun-rim', '#c24423', wall, [disk(0.53)], 0.04),
    panel('sun', '#ffb01b', wall, [disk(0.485)], 0.06),
    panel('sunlight', '#ffdb59', wall, [disk(0.34, -0.071, 0.078)], 0.08),
  ];
}

export function frontierTowerModel({ rings: [footprint], base, height }) {
  const parts = [{ suffix: 'shell', color: '#c7c1ae',
    geometry: { primitive: 'extrude', footprint, base, height } }];
  const faces = walls(footprint).filter(face => face.width >= 3);
  const mural = faces.reduce((best, face) => footprint.every(point => face.distance(point) < 0.1)
    && (!best || dot(face.normal, drive) < dot(best.normal, drive)) ? face : best, undefined);
  for (const [i, face] of faces.entries()) {
    if (mural && Math.abs(dot(face.normal, mural.normal)) > 0.8) continue;
    const windows = [], trim = [];
    const columns = Math.max(1, Math.round(face.width / 3.5));
    const bay = face.width / columns;
    const story = height / 16;
    for (let floor = 0; floor < 16; floor++) {
      const y = base + floor * story;
      for (let col = 0; col < columns; col++) {
        windows.push(rectangle(bay * (col + 0.19), y + story * 0.14, bay * 0.62, story * 0.67));
      }
    }
    for (const level of [0.13, 0.87, 0.95, 0.99]) {
      trim.push(rectangle(0, base + height * level, face.width, 0.16));
    }
    parts.push(panel(`windows-${i + 1}`, '#475463', face, windows, 0.028),
      panel(`trim-${i + 1}`, '#dcd3bb', face, trim, 0.041));
  }
  if (mural) parts.push(...sunshine(mural, base, height));
  return { parts };
}
