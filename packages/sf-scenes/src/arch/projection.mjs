import { evaluateGeometry } from '../native-geometry.mjs';
import { heightSampler, nativeHeightGrid } from './heightfield.mjs';

const meshDescriptors = new WeakMap();
const projectionPlane = { origin: [0, 0], u: [1, 0], v: [0, 1] };

export function projectDrawing({ drawing, plane, heightfield, target }, {
  tolerance = 0.03, spacing = Infinity, offset = 0,
} = {}) {
  if (Boolean(heightfield) === Boolean(target)) throw new Error('Connect exactly one projection target');
  if (!(tolerance > 0) || !(spacing > 0) || !Number.isFinite(offset)) throw new Error('Invalid projection options');
  if (target && !target.primitive && !target.kind) {
    if (!meshDescriptors.has(target)) meshDescriptors.set(target, { ...target, primitive: 'mesh' });
    target = meshDescriptors.get(target);
  }
  let result;
  try {
    result = evaluateGeometry('geo:projection-map', { drawing, target, heightfield: nativeHeightGrid(heightfield) },
      { plane, spacing: spacing === Infinity ? Number.MAX_VALUE : spacing, offset });
  } catch (error) {
    if (error.diagnostic?.code === 'missing-height') return null;
    throw error;
  }
  if (!heightfield || drawing.kind !== 'ribbon') return result;

  const { origin, u, v } = plane ?? projectionPlane;
  const sections = drawing.sections.map(section => section.map(([a, b]) =>
    origin.map((value, i) => value + a * u[i] + b * v[i])));
  const geometry = heightSampler(heightfield).ribbonMesh(sections, offset);
  return geometry && { ...result, geometry };
}
