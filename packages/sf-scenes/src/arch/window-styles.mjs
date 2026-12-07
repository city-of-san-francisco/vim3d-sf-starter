import { wallMesh } from '../facade.mjs';

const glazedDepth = 0.028;
const rail = 0.063;

function rectangular({ l, r, b, t, inset, glass, backing, frame }, { columns = [], rows = [], projection = 0 }) {
  const d = -inset;
  if (projection) {
    const side = (r - l) * 0.22;
    const plan = [[l, d], [l + side, projection], [r - side, projection], [r, d]];
    for (let i = 1; i < plan.length; i++) {
      const [a, rear] = plan[i - 1], [z, front] = plan[i];
      const depth = x => rear + (front - rear) * (x - a) / (z - a);
      const panel = (mesh, start, end, low, high, offset = 0) =>
        mesh.quad([start, low, depth(start) + offset], [end, low, depth(end) + offset],
          [end, high, depth(end) + offset], [start, high, depth(start) + offset]);
      panel(glass, a, z, b + rail, t - rail, -glazedDepth);
      panel(frame, a, z, b, b + rail);
      panel(frame, a, z, t - rail, t);
      panel(frame, a, a + rail / 2, b + rail, t - rail);
      panel(frame, z - rail / 2, z, b + rail, t - rail);
      frame.quad([a, t, rear], [z, t, front], [z, t, d], [a, t, d]);
      frame.quad([a, b, d], [z, b, d], [z, b, front], [a, b, rear]);
    }
  } else {
    const horizontals = [[b, b + rail], ...rows.map(([fraction, width = rail]) => {
      const y = b + fraction * (t - b);
      return [y - width / 2, y + width / 2];
    }), [t - rail, t]];
    const verticals = [[l, l + rail], ...columns.map(fraction => {
      const x = l + fraction * (r - l);
      return [x - rail / 2, x + rail / 2];
    }), [r - rail, r]];
    for (const [i, [low, high]] of horizontals.entries()) {
      frame.panel(l, r, low, high, d);
      if (i) for (const [left, right] of verticals) frame.panel(left, right, horizontals[i - 1][1], low, d);
    }
    glass.panel(l, r, b, t, d - glazedDepth);
  }
  backing.panel(l, r, b, t, d - 2 * glazedDepth);
}

function arched({ l, r, b, t, inset, frame, glass, backing, surround }) {
  const d = -inset, half = (r - l) / 2, center = l + half;
  const rise = Math.min(half, (t - b) * 0.37), spring = t - rise - 0.012;
  const arc = (i, border) => {
    const angle = Math.PI * (1 - i / 12);
    return [center + (half - border) * Math.cos(angle), spring + (rise - border) * Math.sin(angle)];
  };
  frame.panel(l, l + rail, b + rail, spring - rail / 2, d);
  frame.panel(r - rail, r, b + rail, spring - rail / 2, d);
  frame.panel(l, r, b, b + rail, d);
  frame.panel(l, r, spring - rail / 2, spring, d);
  frame.panel(center - rail / 2, center + rail / 2, b + rail, spring - rail / 2, d);
  glass.panel(l, r, b, spring, d - glazedDepth);
  backing.panel(l, r, b, spring, d - 2 * glazedDepth);
  for (let i = 0; i < 12; i++) {
    const [x, y] = arc(i, 0), [nextX, nextY] = arc(i + 1, 0);
    const inner = arc(i, rail), nextInner = arc(i + 1, rail);
    frame.quad([...inner, d], [...nextInner, d], [nextX, nextY, d], [x, y, d]);
    surround.quad([x, y, -0.003], [nextX, nextY, -0.003], [nextX, t, -0.003], [x, t, -0.003]);
    surround.quad([x, y, d], [nextX, nextY, d], [nextX, nextY, -0.003], [x, y, -0.003]);
    for (const [mesh, depth] of [[glass, d - glazedDepth], [backing, d - 2 * glazedDepth]]) {
      mesh.quad([x, spring, depth], [nextX, spring, depth], [nextX, nextY, depth], [x, y, depth]);
    }
  }
}

export const windowStyles = {
  'double-hung': { width: 1.04, height: 1.58, spacing: 1.82, sill: 0.66, depth: 0.21, sillProjection: 0.12,
    floorScale: 1, draw: opening => rectangular(opening, { rows: [[0.49, 0.105]] }) },
  ribbon: { width: 2.13, height: 0.83, spacing: 2.42, sill: 1.02, depth: 0.20, sillProjection: 0.06,
    floorScale: 0.97, draw: opening => rectangular(opening, { columns: [0.25, 0.5, 0.75] }) },
  arched: { width: 1.33, height: 1.77, spacing: 1.96, sill: 0.60, depth: 0.24, sillProjection: 0.14,
    floorScale: 1.09, draw: arched },
  bay: { width: 1.69, height: 1.51, spacing: 2.48, sill: 0.69, depth: 0.23, sillProjection: 0.22,
    floorScale: 1.05, draw: opening => rectangular(opening, { projection: 0.30 }) },
  industrial: { width: 1.67, height: 1.65, spacing: 2.23, sill: 0.63, depth: 0.22, sillProjection: 0.09,
    floorScale: 1.07, draw: opening => rectangular(opening, { columns: [1 / 3, 2 / 3], rows: [[1 / 3], [2 / 3]] }) },
};

const styleNames = Object.keys(windowStyles);
export const defaultWindowStylesByZone = {
  residential: 'double-hung', commercial: 'ribbon', historic: 'arched', victorian: 'bay', industrial: 'industrial',
};

export function selectWindowStyle(position, seed, attributes, stylesByZone = defaultWindowStylesByZone) {
  const { windowStyle, zone } = attributes ?? {};
  if (typeof windowStyle === 'string' && Object.hasOwn(windowStyles, windowStyle)) return windowStyle;
  if (typeof zone === 'string' && Object.hasOwn(stylesByZone, zone) && Object.hasOwn(windowStyles, stylesByZone[zone])) {
    return stylesByZone[zone];
  }
  let hash = 2166136261;
  for (const char of [seed, ...position.map(value => Math.round(value * 1000))].join(':')) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return styleNames[((hash ^ (hash >>> 16)) >>> 0) % styleNames.length];
}

export function windowGeometry(wall, openings, profile) {
  const frame = wallMesh(wall), glass = wallMesh(wall), backing = wallMesh(wall), surround = wallMesh(wall);
  for (const { u: [l, r], v: [b, t] } of openings) {
    profile.draw({ l, r, b, t, inset: profile.depth - 0.075, frame, glass, backing, surround });
    const a = l - rail, z = r + rail, front = profile.sillProjection;
    surround.panel(a, z, b - rail, b, front);
    surround.quad([a, b, front], [z, b, front], [z, b, 0], [a, b, 0]);
  }
  return { frame: frame.mesh, glass: glass.mesh, backing: backing.mesh, surround: surround.mesh };
}
