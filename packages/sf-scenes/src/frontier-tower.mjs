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

const lettering = {
  C: ['41 30 10 01 04 15 35 44'],
  I: ['00 40', '20 25', '05 45'],
  T: ['00 40', '20 25'],
  Y: ['00 22 40', '22 25'],
  O: ['10 30 41 44 35 15 04 01 10'],
  F: ['05 00 40', '02 32'],
  A: ['05 10 30 45', '03 43'],
  W: ['00 15 23 35 40'],
  E: ['40 00 05 45', '02 32'],
};

function stroke([x, y], [u, v], width) {
  const half = width / (2 * Math.hypot(u - x, v - y));
  const nx = (y - v) * half, ny = (u - x) * half;
  return [[x - nx, y - ny], [u - nx, v - ny], [u + nx, v + ny], [x + nx, y + ny]];
}

function badge(wall, base, height) {
  const radius = Math.min(wall.width * 0.40, height * 0.083);
  const centerY = base + height * 0.838;
  const polar = (angle, r) => [r * Math.cos(angle), r * Math.sin(angle)];
  const lines = [], rays = [], letters = [];
  for (let i = 0; i < 96; i++) {
    lines.push(stroke(polar(i * Math.PI / 48, 0.55), polar((i + 1) * Math.PI / 48, 0.55), 0.034));
  }
  for (let i = 0; i < 36; i++) {
    const angle = i * Math.PI / 18;
    rays.push(stroke(polar(angle, 0.638), polar(angle, [1, 0.87, 0.94, 0.81][i % 4]), 0.027));
  }
  for (const [word, top, step] of [['CITY', 0.325, 0.036], ['OF', 0.074, 0.027], ['AWE', -0.113, 0.042]]) {
    const left = -(word.length * 6 - 2) * step / 2;
    for (const [i, letter] of [...word].entries()) {
      for (const path of lettering[letter]) {
        const points = path.split(' ').map(([x, y]) => [left + (i * 6 + Number(x)) * step, top - Number(y) * step]);
        for (let j = 1; j < points.length; j++) letters.push(stroke(points[j - 1], points[j], 0.026));
      }
    }
  }
  const neon = (suffix, shapes, color, strength) => ({
    ...panel(suffix, color, wall, shapes.map(shape => shape.map(([x, y]) =>
      [wall.width / 2 + x * radius, centerY + y * radius])), 0.08),
    emission: { color, strength, pulseHz: 0.32 },
  });
  return [
    neon('badge-ring', lines, '#ff2b81', 5),
    neon('badge-rays', rays, '#ff1f9d', 4.5),
    neon('badge-lettering', wall.reverseWinding
      ? letters.map(shape => shape.map(([x, y]) => [-x, y]).reverse()) : letters, '#ff73b9', 4),
  ];
}

export function frontierTowerModel({ rings: [footprint], base, height }) {
  const parts = [{ suffix: 'shell', color: '#77788f',
    geometry: { primitive: 'extrude', footprint, base, height } }];
  const faces = walls(footprint).filter(face => face.width >= 3);
  const mural = faces.reduce((best, face) => footprint.every(point => face.distance(point) < 0.1)
    && (!best || dot(face.normal, drive) < dot(best.normal, drive)) ? face : best, undefined);
  for (const [i, face] of faces.entries()) {
    if (mural && Math.abs(dot(face.normal, mural.normal)) > 0.8) continue;
    const windows = [], lit = [], trim = [];
    const columns = Math.max(1, Math.round(face.width / 3.5));
    const bay = face.width / columns;
    const story = height / 16;
    for (let floor = 0; floor < 16; floor++) {
      const y = base + floor * story;
      for (let col = 0; col < columns; col++) {
        const window = rectangle(bay * (col + 0.19), y + story * 0.14, bay * 0.62, story * 0.67);
        ((floor * 17 + col * 13 + i * 5) % 23 < 7 ? lit : windows).push(window);
      }
    }
    for (const level of [0.13, 0.87, 0.95, 0.99]) {
      trim.push(rectangle(0, base + height * level, face.width, 0.16));
    }
    parts.push(panel(`windows-${i + 1}`, '#232637', face, windows, 0.028),
      { ...panel(`lit-windows-${i + 1}`, '#d99552', face, lit, 0.028),
        emission: { color: '#ffd09b', strength: 0.76 } },
      panel(`trim-${i + 1}`, '#9994a7', face, trim, 0.041));
  }
  if (mural) parts.push(...badge(mural, base, height));
  return { parts };
}
