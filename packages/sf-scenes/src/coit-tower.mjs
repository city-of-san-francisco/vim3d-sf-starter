import { footprintWalls, surfaceMesh } from './meshes.mjs';

const concrete = '#ded6c3';
const plinth = '#c9bea9';
const recess = '#99907f';
const heightM = 64;
const plinthHeightM = 6;
const bays = 8;
const fullTurn = 2 * Math.PI;

function archBand(point, y, { bottom, spring, rise, top, outer, inner, count, width, steps }) {
  const positions = [], indices = [];
  const pointAt = (angle, level, radius) => {
    const [x, z] = point(angle, radius);
    return [x, y(level), z];
  };
  const quad = (a, b, c, d) => {
    const i = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const slice = (a, b, lowA, lowB, opening) => {
    quad(pointAt(a, lowA, outer), pointAt(a, top, outer), pointAt(b, top, outer), pointAt(b, lowB, outer));
    quad(pointAt(b, lowB, inner), pointAt(b, top, inner), pointAt(a, top, inner), pointAt(a, lowA, inner));
    if (opening) quad(pointAt(a, lowA, outer), pointAt(b, lowB, outer), pointAt(b, lowB, inner), pointAt(a, lowA, inner));
  };
  const step = fullTurn / count;
  const half = step * width / 2;
  for (let i = 0; i < count; i++) {
    const mid = (i + 0.5) * step, left = mid - half, right = mid + half;
    slice(i * step, left, bottom, bottom, false);
    slice(right, (i + 1) * step, bottom, bottom, false);
    quad(pointAt(left, bottom, outer), pointAt(left, spring, outer),
      pointAt(left, spring, inner), pointAt(left, bottom, inner));
    quad(pointAt(right, bottom, inner), pointAt(right, spring, inner),
      pointAt(right, spring, outer), pointAt(right, bottom, outer));
    const shoulder = Array.from({ length: steps + 1 }, (_, j) => {
      const t = j * Math.PI / steps;
      return [mid - half * Math.cos(t), spring + rise * Math.sin(t)];
    });
    for (let j = 0; j < steps; j++) {
      const [a, lowA] = shoulder[j], [b, lowB] = shoulder[j + 1];
      slice(a, b, lowA, lowB, true);
    }
  }
  return { primitive: 'mesh', positions, indices };
}

export function coitTowerModel({ rings: [footprint], base, heightScale, lod }) {
  // The surveyed outline includes a lobby and long annex north of the shaft.
  const south = Math.max(...footprint.map(([, z]) => z));
  const rotunda = footprint.filter(([, z]) => z > south - 19);
  const x = (Math.min(...rotunda.map(([x]) => x)) + Math.max(...rotunda.map(([x]) => x))) / 2;
  const z = south - 10.8;
  const y = metres => base + heightScale * metres;
  const camera = { name: 'Coit-Tower', position: [x - 84, y(36), z + 100], target: [x, y(32), z - 4] };
  const point = (angle, radius) => [x + radius * Math.cos(angle), z + radius * Math.sin(angle)];
  const circle = (radius, segments = 64) => Array.from({ length: segments }, (_, i) => point(i * fullTurn / segments, radius));
  const parts = [];
  const add = (suffix, geometry, color = concrete) => parts.push({ suffix, geometry, color });
  const extrude = (suffix, outline, low, high, color) =>
    add(suffix, { primitive: 'extrude', footprint: outline, base: y(low), height: (high - low) * heightScale }, color);
  const solid = (suffix, radius, low, high, color) => extrude(suffix, circle(radius), low, high, color);
  const band = (suffix, outer, inner, low, high) => {
    const rings = [circle(outer), circle(inner)];
    const sides = footprintWalls(rings, y(low), (high - low) * heightScale);
    const cap = surfaceMesh(rings, y(high));
    const offset = sides.positions.length / 3;
    add(suffix, { primitive: 'mesh', positions: [...sides.positions, ...cap.positions],
      indices: [...Array.from({ length: offset }, (_, i) => i), ...cap.indices.map(i => i + offset)] });
  };
  const arch = (suffix, settings) => add(suffix, archBand(point, y, settings));

  extrude('footprint-base', footprint, 0, plinthHeightM, plinth);
  if (lod === 0) {
    extrude('tower-massing', circle(5.75, 12), plinthHeightM, heightM);
    return { parts, camera };
  }

  const flutes = lod === 1 ? [5.75, 5.75] : lod === 2 ? [5.75, 5.52, 5.52, 5.75] : [5.75, 5.75, 5.6, 5.47, 5.6, 5.75];
  const segments = 16 * flutes.length;
  extrude('shaft', Array.from({ length: segments }, (_, i) => point(i * fullTurn / segments, flutes[i % flutes.length])),
    plinthHeightM, 43.2);
  solid('shaft-collar', 5.79, 43.2, 44.3);
  if (lod === 1) {
    solid('upper-drum', 5.46, 44.3, 57.6);
    band('observation-crown', 4.82, 3.8, 57.6, heightM);
    return { parts, camera };
  }

  solid('drum-recess-backing', 4.88, 44.3, 55.2, recess);
  arch('drum-arches', { bottom: 44.3, spring: 51.4, rise: 1.26, top: 55.2, outer: 5.49, inner: 4.76,
    count: bays, width: 0.58, steps: lod === 2 ? 6 : 12 });
  if (lod === 3) {
    solid('clerestory-recess-backing', 4.96, 55.15, 57.6, recess);
    arch('clerestory-windows', { bottom: 55.65, spring: 56.57, rise: 0.25, top: 57.63, outer: 5.5, inner: 4.8,
      count: bays * 3, width: 0.53, steps: 6 });
  }
  band('observation-sill', 5.52, 3.88, 55.17, lod === 3 ? 55.66 : 57.66);
  solid('observation-floor', 4.93, 57.59, 57.8);
  arch('open-observation-arches', { bottom: 57.77, spring: 61.2, rise: 0.87, top: 63.2,
    outer: 4.83, inner: 4.03, count: bays, width: 0.56, steps: lod === 2 ? 6 : 12 });
  band('parapet', 4.91, 3.97, 63.16, heightM);
  return { parts, camera };
}
