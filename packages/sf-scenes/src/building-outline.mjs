import { evaluateGeometry } from './native-geometry.mjs';

const maxSymbols = 4096;
const maxIterations = 16;

function simpleRing(points) {
  const cross = ([ax, az], [bx, bz], [cx, cz]) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const overlap = (a, b, c, d) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d));
  const size = points.length;
  if (new Set(points.map(point => point.join(','))).size !== size) return false;
  for (let i = 0; i < size; i++) {
    const a = points[i], b = points[(i + 1) % size], next = points[(i + 2) % size];
    if (cross(a, b, next) === 0 && (b[0] - a[0]) * (next[0] - b[0]) + (b[1] - a[1]) * (next[1] - b[1]) < 0) {
      return false;
    }
    for (let j = i + 2; j < size; j++) {
      if (i === 0 && j === size - 1) continue;
      const c = points[j], d = points[(j + 1) % size];
      if (overlap(a[0], b[0], c[0], d[0]) && overlap(a[1], b[1], c[1], d[1])
        && Math.sign(cross(a, b, c)) * Math.sign(cross(a, b, d)) <= 0
        && Math.sign(cross(c, d, a)) * Math.sign(cross(c, d, b)) <= 0) return false;
    }
  }
  return true;
}

export function buildingOutlineProps({ axiom, rules = {}, iterations = 0, angleDeg = 90, seed = 0, stepM = 1 }) {
  if (typeof axiom !== 'string' || !axiom.length || axiom.length > maxSymbols
    || !Number.isInteger(iterations) || iterations < 0 || iterations > maxIterations
    || !Number.isFinite(angleDeg) || Math.abs(angleDeg) > 360 || angleDeg === 0
    || !Number.isSafeInteger(seed) || !Number.isFinite(stepM) || stepM <= 0
    || !rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error('Invalid building L-system settings');

  const replacements = new Map(Object.entries(rules).map(([symbol, rule]) => {
    const alternatives = Array.isArray(rule) ? rule : [rule];
    if (symbol.length !== 1 || !alternatives.length
      || !alternatives.every(value => typeof value === 'string' && value.length <= maxSymbols)) {
      throw new Error(`Invalid building L-system rule: ${symbol}`);
    }
    return [symbol, alternatives];
  }));
  let commands = axiom;
  let state = seed >>> 0;
  for (let i = 0; i < iterations; i++) {
    let next = '';
    for (const symbol of commands) {
      const rules = replacements.get(symbol);
      if (rules?.length > 1) state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      next += rules ? rules[Math.floor(state / 2 ** 32 * rules.length)] : symbol;
      if (next.length > maxSymbols) throw new Error('Building L-system exceeds its symbol budget');
    }
    commands = next;
  }

  return { axiom: `{.${commands.replace(/[^F+-]/g, '').replaceAll('F', 'F.')}}`,
    rules: [], generations: 0, angle: -angleDeg, step: stepM, seed };
}

export function evaluateBuildingOutline(props) {
  return evaluateGeometry('geo:lsystem', {}, props);
}

export function buildingOutline(plan) {
  const props = buildingOutlineProps(plan);
  let result;
  try {
    result = evaluateBuildingOutline(props);
  } catch (error) {
    if (error.diagnostic?.code !== 'invalid-geometry') throw error;
    throw new Error('Building L-system must trace one closed simple ring', { cause: error });
  }
  const { footprint, polylines } = result;
  const round = value => Number((value / props.step).toFixed(9));
  const [endX, , endZ] = polylines[0]?.vertices.at(-1) ?? [];
  const points = footprint.map(point => point.map(round));
  if (points.length > 1 && points[0].every((value, axis) => value === points.at(-1)[axis])) points.pop();
  if (round(endX) !== 0 || round(endZ) !== 0 || points.length < 3 || !simpleRing(points)) {
    throw new Error('Building L-system must trace one closed simple ring');
  }
  return points.map(point => point.map(value => value * props.step));
}
