import { evaluateGeometry } from '../native-geometry.mjs';

const sameXZ = (a, b) => a[0] === b[0] && a[2] === b[2];

function checkedVertices(curve) {
  if (curve?.kind !== 'curve' || !Array.isArray(curve.vertices) || !Array.from(curve.vertices).every(point =>
    Array.isArray(point) && point.length === 3 && Array.from(point).every(Number.isFinite))) {
    throw new Error('Expected a curve with finite XYZ vertices');
  }
  return curve.vertices;
}

export function curvePoints(curve, { allowDegenerate = false } = {}) {
  const points = checkedVertices(curve).filter((point, i, input) => !i || !sameXZ(input[i - 1], point));
  const closed = points.length > 1 && sameXZ(points[0], points.at(-1));
  if (closed) points.pop();
  if (points.length < (closed ? 3 : 2)) {
    if (allowDegenerate) return null;
    throw new Error('Not enough noncoincident XZ vertices for the curve');
  }
  return { points, closed };
}

export function offsetCurve(curve, distance = 0, miterLimit = 4) {
  if (!Number.isFinite(distance) || !Number.isFinite(miterLimit) || miterLimit < 1) {
    throw new Error('Curve offset requires finite distance and miterLimit of at least 1');
  }
  const input = checkedVertices(curve);
  if (input.length < 2) throw new Error('Curve offset needs at least two XYZ vertices');
  if (distance === 0) return curve;
  const runs = [];
  for (const point of input) {
    const run = runs.at(-1);
    if (!run || !sameXZ(run[0], point)) runs.push([point]);
    else if (run.at(-1)[1] !== point[1]) run.push(point);
  }
  if (runs.length === 1) {
    if (runs[0].length > 1) return curve;
    throw new Error('Not enough noncoincident XZ vertices for the curve');
  }
  const evaluate = source => evaluateGeometry('geo:offset', { curve: source, distance }, { miterLimit }).curve;
  if (runs.length === input.length && (!sameXZ(input[0], input.at(-1)) || input[0][1] === input.at(-1)[1])) {
    return evaluate(curve);
  }
  const vertices = runs.map(([[x, , z]], i) => [x, i, z]);
  const offset = evaluate({ ...curve, vertices });
  const points = offset.vertices;
  const bevelAtVerticalSeam = runs[0].length > 1 && points[1][1] === 0 && points.at(-1)[1] === 0;
  const restored = points.flatMap(([x, i, z], j) => {
    if (bevelAtVerticalSeam && j === 0) return [];
    if (bevelAtVerticalSeam && j === 1) return runs[0].map(([, y]) => [x, y, z]);
    const heights = j === points.length - 1 && i === 0 ? runs.at(-1)
      : j && points[j - 1][1] === i ? [runs[i].at(-1)] : runs[i];
    return heights.map(([, y]) => [x, y, z]);
  });
  if (bevelAtVerticalSeam) restored.push([points[1][0], runs.at(-1).at(-1)[1], points[1][2]]);
  return { ...offset, vertices: restored };
}
