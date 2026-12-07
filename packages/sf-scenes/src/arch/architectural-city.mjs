import { facadeGeometry, wallFrame } from '../facade.mjs';
import { ringArea } from '../meshes.mjs';
import { geometryObject } from './building-base.mjs';
import { offsetCurve } from './curve-offset.mjs';
import { heightSampler } from './heightfield.mjs';

const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
const mesh = () => ({ primitive: 'mesh', positions: [], indices: [] });

function append(target, { positions, indices }) {
  const offset = target.positions.length / 3;
  for (const value of positions) target.positions.push(value);
  for (const index of indices) target.indices.push(index + offset);
}

function block(target, { point, outward }, l, r, b, t, rear, front) {
  const start = target.positions.length / 3;
  for (const [u, y, d] of [
    [l, b, rear], [r, b, rear], [r, t, rear], [l, t, rear],
    [l, b, front], [r, b, front], [r, t, front], [l, t, front],
  ]) target.positions.push(...point(u, y, d));
  const faces = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1,
    3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = faces.slice(i, i + 3);
    target.indices.push(start + a, start + (outward === 1 ? b : c), start + (outward === 1 ? c : b));
  }
}

function chamfer(ring, depth) {
  return ring.flatMap((b, i) => {
    const a = ring.at(i - 1), c = ring[(i + 1) % ring.length];
    if (cross(a, b, c) <= 1e-8 || !depth) return [b];
    const cut = Math.min(depth, distance(a, b) / 4, distance(b, c) / 4);
    return [mix(b, a, cut / distance(a, b)), mix(b, c, cut / distance(b, c))];
  });
}

function wallCorners(ring) {
  return ring.filter((b, i) => {
    const a = ring.at(i - 1), c = ring[(i + 1) % ring.length];
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    return dot <= 0 || Math.abs(cross(a, b, c)) > dot * 1e-8;
  });
}

function style(seed, name) {
  let value = seed | 0;
  for (const c of name) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return (value ^ (value >>> 16)) >>> 0;
}

function tier(footprint, base, floors, floorHeight, foundation, variant, bevelM, detail) {
  const ring = ringArea(footprint) > 0 ? footprint : [...footprint].reverse();
  const height = foundation + floors * floorHeight;
  const bounds = { primitive: 'extrude', footprint: chamfer(wallCorners(ring), bevelM), base, height };
  const layout = {
    floors, floor_height: floorHeight, sill: foundation + 0.73,
    width: [1.02, 1.33, 1.62][variant % 3],
    height: [1.48, 1.64, 1.34][variant % 3],
    spacing: [1.83, 2.18, 2.38][variant % 3], margin: 0.22, min_facet_width: 1.65,
    depth: 0.18, mode: 'inset',
  };
  layout.height = Math.min(layout.height, floorHeight - 0.89);
  const cut = detail && layout.height > 0;
  const mass = cut ? { primitive: 'openings', ...layout, inputs: { base: bounds } } : bounds;
  const frame = mesh(), pane = mesh(), backing = mesh(), stone = mesh();
  for (const [i, a] of bounds.footprint.entries()) {
    const wall = wallFrame(a, bounds.footprint[(i + 1) % bounds.footprint.length]);
    if (!wall) continue;
    const { width: span } = wall;
    const { width, spacing, margin, depth } = layout;
    if (cut && span >= Math.max(layout.min_facet_width, width + 2 * margin)) {
      const count = 1 + Math.floor((span - width - 2 * margin) / spacing);
      const start = (span - (count - 1) * spacing) / 2;
      const openings = Array.from({ length: floors }, (_, f) => Array.from({ length: count }, (_, j) => {
        const u = start + j * spacing, y = base + layout.sill + f * floorHeight;
        return { u: [u - width / 2, u + width / 2], v: [y, y + layout.height],
          mode: 'cut', depth: depth - 0.06, kind: 'window', doubleHung: variant % 3 === 0 };
      })).flat();
      const { trim, infill } = facadeGeometry(wall, base, base + height, openings,
        { trimWidthM: 0.062, buildSiding: false });
      append(frame, trim);
      append(pane, infill);
      append(backing, facadeGeometry(wall, base, base + height,
        openings.map(opening => ({ ...opening, depth: depth - 0.012 })), { buildSiding: false }).infill);
      if (variant % 3 !== 0) {
        for (const { u: [l, r], v: [b, t] } of openings) {
          const m = (l + r) / 2;
          block(frame, wall, m - 0.027, m + 0.027, b + 0.04, t - 0.04, -0.13, -0.08);
        }
      }
    }
    const roof = base + height;
    block(stone, wall, 0, span, roof - 0.17, roof + 0.04, -0.16, 0.105);
    block(stone, wall, 0, span, roof + 0.04, roof + 0.39, -0.18, -0.02);
    if (detail && span > 0.6) {
      for (let f = 1; f < floors; f++) {
        const y = base + foundation + f * floorHeight;
        block(stone, wall, 0, span, y - 0.06, y + 0.045, -0.03, variant % 2 ? 0.045 : 0.075);
      }
    }
  }
  return { mass, frame, pane, backing, stone };
}

const surfaces = {
  concrete: { material: 'stone-facade', tint: true, roughness: 0.72 },
  stone: { color: '#a7a19a', roughness: 0.78 },
  glazing: { color: '#c3d4d8', roughness: 0.09, transmission: 0.92, ior: 1.52 },
  backing: { color: '#41484b', roughness: 0.9 },
  metal: { color: '#737777', roughness: 0.34, metalness: 0.82 },
  sidewalk: { color: '#dfdad3', material: 'sidewalk', tint: true, roughness: 0.85 },
  bench: { color: '#67594a', roughness: 0.7 },
};

function surface(name, geometry, style) {
  return { ...geometryObject(name, geometry, style.color), ...style };
}

export function articulateBuildings({ buildings, heightfield }, {
  seed = 2007, floorHeightM = 2.65, bevelM = 0.085, detailBounds, setbackMinFloors = 6, finishes = {},
} = {}) {
  if (!Number.isSafeInteger(seed) || !Number.isFinite(floorHeightM) || floorHeightM <= 0
    || !Number.isFinite(bevelM) || bevelM < 0 || !Number.isSafeInteger(setbackMinFloors) || setbackMinFloors < 2
    || (detailBounds && (!Array.isArray(detailBounds) || detailBounds.length !== 4
      || !detailBounds.every(Number.isFinite) || detailBounds[0] >= detailBounds[2] || detailBounds[1] >= detailBounds[3]))) {
    throw new RangeError('Invalid architectural building options');
  }
  const sampler = heightfield && heightSampler(heightfield);
  const meshes = [];
  const glass = mesh(), backing = mesh(), metal = mesh(), stone = mesh();
  for (const building of buildings.meshes) {
    const { name, geometry: shell, center: [x, z] } = building;
    if (shell?.primitive !== 'extrude') {
      meshes.push(building);
      continue;
    }
    const variant = style(seed, name);
    const detail = !detailBounds
      || (detailBounds[0] <= x && x <= detailBounds[2] && detailBounds[1] <= z && z <= detailBounds[3]);
    const floors = Math.max(1, Math.round(shell.height / floorHeightM));
    const datum = sampler?.sample([x, z]) ?? shell.base;
    const foundation = Math.max(0, Math.min(shell.height * 0.24, datum - shell.base));
    const h = (shell.height - foundation) / floors;
    const ring = shell.footprint;
    const winding = Math.sign(ringArea(ring));
    const setback = floors >= setbackMinFloors
      && ring.every((point, i) => cross(ring.at(i - 1), point, ring[(i + 1) % ring.length]) * winding >= 0);
    const stories = [
      [ring, shell.base, floors - Number(setback), foundation],
      ...(setback ? [[ring.map(p => mix(p, [x, z], 0.17)), shell.base + shell.height - h, 1, 0]] : []),
    ];
    for (const [i, [footprint, base, count, plinth]] of stories.entries()) {
      const { mass, pane, frame, backing: interior, stone: trim } = tier(footprint, base, count, h, plinth, variant, bevelM, detail);
      const color = ['#ebe5dc', '#dbdad5', '#f0e7db', '#e5ddd4'][variant % 4];
      meshes.push(surface(`${name}--mass-${i + 1}`, mass, { ...surfaces.concrete, color, ...finishes.concrete }));
      append(glass, pane);
      append(backing, interior);
      append(metal, frame);
      append(stone, trim);
    }
  }
  for (const [name, geometry, finish] of [
    ['city-glazing', glass, 'glazing'], ['city-window-backing', backing, 'backing'],
    ['city-window-metal', metal, 'metal'], ['city-cornices', stone, 'stone'],
  ]) {
    if (geometry.indices.length) meshes.push(surface(name, geometry, { ...surfaces[finish], ...finishes[finish] }));
  }
  return { meshes, sources: buildings.sources };
}

export function streetDetails({ curve, heightfield }, {
  roadHalfWidthM = 2.75, sidewalkWidthM = 1.45, curbHeightM = 0.16, poleSpacingM = 21, finishes = {},
} = {}) {
  if (![roadHalfWidthM, sidewalkWidthM, curbHeightM, poleSpacingM].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Streetscape dimensions and pole spacing must be positive');
  }
  const sampler = heightSampler(heightfield);
  const meshes = [], poles = mesh(), seats = mesh();
  for (const side of [-1, 1]) {
    const edge = offsetCurve(curve, side * roadHalfWidthM).vertices;
    const outer = offsetCurve(curve, side * (roadHalfWidthM + sidewalkWidthM)).vertices;
    const xz = ([x, , z]) => [x, z];
    const sections = edge.map((p, i) => [p, outer[i]].map(xz));
    const sidewalk = sampler.ribbonMesh(sections, 0.08 + curbHeightM);
    if (sidewalk) meshes.push(surface(`sidewalk-${side > 0 ? 'right' : 'left'}`, sidewalk, { ...surfaces.sidewalk, ...finishes.sidewalk }));
    const curb = mesh();
    let remaining = side > 0 ? poleSpacingM / 2 : 6, n = 0;
    for (let i = 1; i < edge.length; i++) {
      const a = xz(edge[i - 1]), b = xz(edge[i]);
      const y = sampler.sample(a) + 0.08, endY = sampler.sample(b) + 0.08;
      const first = curb.positions.length / 3;
      curb.positions.push(a[0], y, a[1], b[0], endY, b[1], b[0], endY + curbHeightM, b[1], a[0], y + curbHeightM, a[1]);
      const face = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      curb.indices.push(...face.map(index => first + index));
      const span = distance(a, b);
      while (span > remaining) {
        const c = mix(a, xz(outer[i - 1]), 0.42), d = mix(b, xz(outer[i]), 0.42);
        const p = mix(c, d, remaining / span);
        const ground = sampler.sample(p) + 0.08 + curbHeightM;
        const frame = wallFrame(p, [p[0] + (b[0] - a[0]) / span, p[1] + (b[1] - a[1]) / span], side);
        block(poles, frame, -0.065, 0.065, ground - 0.04, ground + 3.65, -0.065, 0.065);
        block(poles, frame, -0.13, 0.13, ground + 3.55, ground + 3.68, -0.47, 0.12);
        if (n++ % 3 === 1) {
          const bench = wallFrame(mix(p, d, 0.25), [p[0] + (b[0] - a[0]) * 3, p[1] + (b[1] - a[1]) * 3], side);
          const feet = [0.65, 1.95].map(u => ({ u, heights: [u, u + 0.08].flatMap(x =>
            [0.11, 0.35].map(depth => sampler.sample(xz(bench.point(x, 0, depth))))) }));
          const sidewalkOffset = 0.08 + curbHeightM;
          if (feet.every(({ heights }) => heights.every(Number.isFinite))) {
            const seat = Math.max(...feet.flatMap(({ heights }) => heights)) + sidewalkOffset + 0.42;
            block(seats, bench, 0.55, 2.13, seat, seat + 0.07, 0.02, 0.42);
            for (const { u, heights } of feet) {
              block(poles, bench, u, u + 0.08, Math.min(...heights) + sidewalkOffset - 0.04, seat, 0.11, 0.35);
            }
          }
        }
        remaining += poleSpacingM;
      }
      remaining -= span;
    }
    meshes.push(surface(`curb-${side > 0 ? 'right' : 'left'}`, curb, { ...surfaces.stone, ...finishes.stone }));
  }
  if (poles.indices.length) meshes.push(surface('street-metal', poles, { ...surfaces.metal, ...finishes.metal }));
  if (seats.indices.length) meshes.push(surface('street-bench', seats, { ...surfaces.bench, ...finishes.bench }));
  return { meshes, sources: [] };
}
