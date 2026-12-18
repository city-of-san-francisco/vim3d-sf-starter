import { architecturalPositions } from '@constructive-3d/core';
import { evaluateGeoNode } from '../c3d-nodes.mjs';

/**
 * A small parametric rewriting grammar, in the spirit of an L-system: each
 * symbol `{ s, ...params }` is replaced by the symbols its rule returns
 * until only terminal shapes remain. Terminals carry a `shape` (`box`,
 * `prism` or `profile`, all simple extrusions) and the `part` they paint.
 */
export function derive(axiom, rules, context, maxSteps = 16) {
  let symbols = [axiom];
  for (let step = 0; step < maxSteps; step++) {
    let rewritten = false;
    symbols = symbols.flatMap(symbol => {
      if (symbol.shape) return [symbol];
      const rule = rules[symbol.s];
      if (!rule) throw new Error(`No Victorian grammar rule for ${symbol.s}`);
      rewritten = true;
      return (rule(symbol, context) ?? []).filter(Boolean);
    });
    if (!rewritten) return symbols;
  }
  throw new Error(`Victorian grammar did not terminate in ${maxSteps} steps`);
}

export const box = (part, u0, u1, v0, v1, y, height) => ({ shape: 'box', part, args: [u0, u1, v0, v1, y, height] });
export const prism = (part, ring, y, height, options) => ({ shape: 'prism', part, args: [ring, y, height, options] });
export const profile = (part, points, v0, v1) => ({ shape: 'profile', part, args: [points, v0, v1] });

export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function centroid(ring) {
  return ring.reduce(([u, v], p) => [u + p[0] / ring.length, v + p[1] / ring.length], [0, 0]);
}

/** Unit outward normals of a convex plan ring's edges. */
function edgeNormals(ring) {
  const [cu, cv] = centroid(ring);
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let n = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
    const mid = lerp(a, b, 0.5);
    if (n[0] * (mid[0] - cu) + n[1] * (mid[1] - cv) < 0) n = [-n[0], -n[1]];
    return n;
  });
}

/** Grows a convex plan ring by `distance` on its exposed edges; edge 0 (against the wall) stays put. */
export function offsetRing(ring, distance) {
  const normals = edgeNormals(ring).map((n, i) => (i === 0 ? [0, 0] : n));
  return ring.map((point, i) => {
    const prev = normals[(i + ring.length - 1) % ring.length], next = normals[i];
    const [nu, nv] = [prev[0] + next[0], prev[1] + next[1]];
    const dot = prev[0] * next[0] + prev[1] * next[1];
    const scale = distance / (1 + dot || 1);
    return [point[0] + nu * scale, point[1] + nv * scale];
  });
}

/**
 * Traces a closed turtle outline with Constructive3D's native `geo:lsystem`, then
 * places it on the facade: the turtle starts at `[u, v]` heading `heading`
 * degrees from +u, and `+` turns towards the street.
 */
export function turtlePlan(axiom, [u, v], heading = 0, rules = []) {
  const { footprint } = evaluateGeoNode('geo:lsystem', { axiom, rules, generations: rules.length ? 1 : 0, seed: 0 });
  const cos = Math.cos(heading * Math.PI / 180), sin = Math.sin(heading * Math.PI / 180);
  return footprint.map(([x, z]) => [u + x * cos + z * sin, v + x * sin - z * cos]);
}

const deg = radians => radians * 180 / Math.PI;

/** Plan out from v = 0, ordered with the facade attachment as edge 0. */
export function bayPlan(u, width, depth, angle = 90) {
  return angle >= 90 ? squareBayPlan(u, width, depth) : nativeBayPlan(u, width, depth, angle);
}

function squareBayPlan(u, width, depth) {
  const half = width / 2;
  return [[u + half, 0], [u - half, 0], [u - half, depth], [u + half, depth]];
}

function nativeBayPlan(u, width, depth, angle) {
  // Preserve at least 30% of the width for the front windows, even at shallow angles.
  const reach = Math.min(depth, width * 0.35 * Math.tan(angle * Math.PI / 180));
  const positions = architecturalPositions('baywindow', [width, reach, 1, angle]);
  // Use the bottom cap's four corners for the windowed walls.
  return [3, 0, 15, 6].map(i => [u + positions[i], positions[i + 2]]);
}

/** A regular polygon plan traced by the turtle, with a vertex at angle `phase` around `[u, v]`. */
export function polygonPlan(u, v, radius, sides, phase = Math.PI / sides) {
  const step = 2 * radius * Math.sin(Math.PI / sides);
  const axiom = `{.${`F(${step})+(${360 / sides}).`.repeat(sides)}}`;
  return turtlePlan(axiom, [u + radius * Math.cos(phase), v + radius * Math.sin(phase)], deg(phase + Math.PI / 2 + Math.PI / sides));
}

/**
 * A wall from plan point `a` to `b` facing `normal`, rendered by
 * `src/facade.mjs` so its openings are inset or cut like any facade.
 * `openings` are `{ u: [left, right], v: [bottom, top] }` with `u` measured
 * from `a`; a `front` wall also receives the lot's `opening` terminals.
 */
export const wall = (part, a, b, normal, y, top, openings = [], flags = {}) =>
  ({ shape: 'wall', part, args: [a, b, normal, y, top, openings], ...flags });

/** A window or door in the lot's front wall, with `u` in the facade frame. */
export const opening = (u0, u1, y0, y1, kind = 'window') => ({ shape: 'opening', args: { u: [u0, u1], v: [y0, y1], kind } });

/** Walls for the exposed faces of a convex plan ring, glazed one row per storey where they face the street. */
export function faceWalls(ring, y, top, rows, { margin = 0.18, windowWidth = 1 } = {}) {
  const normals = edgeNormals(ring);
  return ring.flatMap((a, i) => {
    if (i === 0) return [];
    const b = ring[(i + 1) % ring.length], n = normals[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const inset = Math.max(margin, (length - windowWidth) / 2);
    // A recess moves the glazing back along the face normal; keep it in front of the wall at v = 0.
    const clearance = Math.min(lerp(a, b, inset / length)[1], lerp(a, b, 1 - inset / length)[1]);
    const recess = n[1] > 0 ? Math.max(0, Math.min(0.12, clearance / n[1] / 2)) : 0;
    const glazed = n[1] >= 0.25 && length - 2 * inset >= 0.35;
    const openings = glazed ? rows.map(row => ({ u: [inset, length - inset], v: [row.y, row.y + row.height] })) : [];
    return [wall('body', a, b, n, y, top, openings, { recess, footprint: ring })];
  });
}

/** Window rows for the storeys between `bottom` and `top`. */
export function storeyRows(context, bottom, top, fill = 0.6) {
  const rows = [];
  const { floorHeight } = context;
  for (let y = context.podiumTop; y + floorHeight * 0.5 < context.eaves; y += floorHeight) {
    const sill = y + floorHeight * 0.2;
    const height = Math.min(context.windowHeight ?? 2.1, floorHeight * fill);
    if (sill >= bottom && sill + height <= top) rows.push({ y: sill, height });
  }
  return rows;
}
