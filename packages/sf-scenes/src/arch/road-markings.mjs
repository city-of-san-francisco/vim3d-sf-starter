import { geometryObject } from './building-base.mjs';
import { offsetCurve } from './curve-offset.mjs';
import { heightSampler } from './heightfield.mjs';

export function roadMarkings(curve, heightfield, {
  style = 'none', color = '#e4ab28', widthM = 0.12, gapM = 0.12, roughness = 0.74, surfaceOffsetM = 0,
} = {}) {
  if (style === 'none') return [];
  if (!['single-solid', 'double-solid'].includes(style) || !/^#[0-9a-f]{6}$/i.test(color)
    || !Number.isFinite(widthM) || widthM <= 0 || !Number.isFinite(gapM) || gapM <= 0
    || !Number.isFinite(surfaceOffsetM) || !Number.isFinite(roughness) || roughness < 0 || roughness > 1) {
    throw new RangeError('Invalid road marking options');
  }
  if (!curve || !heightfield) throw new Error('Road markings require a centerline curve and heightfield');
  const sampler = heightSampler(heightfield);
  const xz = ([x, , z]) => [x, z];
  const shift = (gapM + widthM) / 2;
  return (style === 'double-solid' ? [-shift, shift] : [0]).map((offset, i) => {
    const first = offsetCurve(curve, offset + widthM / 2).vertices;
    const second = offsetCurve(curve, offset - widthM / 2).vertices;
    const sections = first.map((point, j) => [xz(point), xz(second[j])]);
    const geometry = sampler.ribbonMesh(sections, surfaceOffsetM + 0.004);
    if (!geometry) throw new Error('Road marking extends outside the terrain');
    return { ...geometryObject(`centerline-paint-${i + 1}`, geometry, color), roughness };
  });
}
