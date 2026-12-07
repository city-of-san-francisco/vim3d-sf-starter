import { evaluateGeometry } from '../native-geometry.mjs';
import { articulateBuildings, streetDetails } from './architectural-city.mjs';
import { geometryObject, placeBuildings } from './building-base.mjs';
import { buildingLots, copyAlongCurve, lotBaselines } from './copy-along-curve.mjs';
import { offsetCurve } from './curve-offset.mjs';
import { nativeHeightGrid } from './heightfield.mjs';
import { noiseHeightfield } from './noise-terrain.mjs';
import { copiedBuildingMeshes } from './placed-buildings.mjs';
import { projectDrawing } from './projection.mjs';
import { roadMarkings } from './road-markings.mjs';
import { terrainApron } from './terrain-apron.mjs';

const port = (name, type) => ({ name, type });
const optional = (name, type) => ({ name, type, optional: true });
const heightfield = optional('heightfield', 'dem-grid');

function finishSurface({ surface }, { options: { color, material, tint, roughness } = {} }) {
  return { ...surface, meshes: surface.meshes.map(mesh => ({ ...mesh, color: color ?? mesh.color,
    ...(material !== undefined && { material }), ...(tint !== undefined && { tint }),
    ...(roughness !== undefined && { roughness }) })) };
}

function projectLayer({ drawing, plane, heightfield, target, drawings, footprints }, { options = {} }) {
  drawing ??= options.drawing;
  plane ??= options.plane;
  const meshes = [];
  const jobs = drawing ? [{ drawing, plane, heightfield, target }] : drawings?.drawings ?? (footprints?.meshes ?? [])
    .filter(({ geometry }) => geometry?.primitive === 'extrude')
    .slice(0, options.maxFootprints ?? 24)
    .map(({ name, geometry: { footprint }, feature }) => ({
      drawing: { kind: 'curve', id: `${name}--grade`, vertices: [...footprint, footprint[0]] }, feature,
    }));
  let single;
  for (const [i, job] of jobs.entries()) {
    const result = projectDrawing({
      drawing: job.drawing, plane: job.plane ?? plane,
      heightfield: job.heightfield ?? (job.target ? undefined : heightfield),
      target: job.target ?? target,
    }, options);
    if (!result) continue;
    if (drawing) single = result;
    const mesh = geometryObject(result.feature.id ?? `projection-${i + 1}`, result.geometry,
      options.color ?? '#cdefff', job.feature);
    if (result.feature.kind === 'point') {
      const { pointSizeM = 0.35 } = options;
      if (!Number.isFinite(pointSizeM) || pointSizeM <= 0) throw new Error('Projection pointSizeM must be positive');
      mesh.pointSizeM = pointSizeM;
    }
    meshes.push(mesh);
  }
  return { meshes, sources: drawings?.sources ?? footprints?.sources ?? [], ...single };
}

export const architectureLayers = {
  'geo:offset': {
    inputs: [optional('curve', 'object'), optional('distance', 'number')],
    outputs: [port('curve', 'object'), port('geometry', 'object'), port('curves', 'array')],
    render(inputs, settings, _materials, id) {
      const source = inputs.curve ?? settings.curve;
      if (!source) return { meshes: [], sources: [] };
      const distance = inputs.distance ?? settings.distance;
      const curve = offsetCurve(source, distance, settings.miterLimit);
      const geometry = { primitive: 'curve', vertices: curve.vertices };
      const curves = settings.options?.lotClearance ? lotBaselines(source, distance, settings.miterLimit) : [curve];
      return { curve, curves, geometry, meshes: [geometryObject(id || 'offset-curve', geometry, settings.options?.color ?? '#cdefff')], sources: [] };
    },
  },
  'gen:copy-along-curve': {
    inputs: [port('curve', 'object'), heightfield, optional('footprint', 'array'), optional('road', 'object')],
    render(inputs, { options }, _materials, id) {
      return copyAlongCurve(inputs, options, id || undefined);
    },
  },
  'gen:building-lots': {
    inputs: [port('curve', 'object'), heightfield, optional('footprint', 'array'), optional('road', 'object'),
      optional('leftBaselines', 'array'), optional('rightBaselines', 'array')],
    outputs: [port('points', 'array'), port('stats', 'object')],
    render(inputs, { options }) {
      return buildingLots(inputs, options);
    },
  },
  'map:copied-buildings': {
    inputs: [port('geometry', 'object')],
    render({ geometry }, { options }, _materials, id) {
      return { meshes: copiedBuildingMeshes(geometry, id || 'buildings', options?.color ?? '#c8b8a5'), sources: [] };
    },
  },
  'map:architectural-buildings': {
    inputs: [port('buildings', 'map-layer'), heightfield],
    render(inputs, { options }) {
      return articulateBuildings(inputs, options);
    },
  },
  'map:street-details': {
    inputs: [port('curve', 'object'), port('heightfield', 'dem-grid')],
    render(inputs, { options }) {
      return streetDetails(inputs, options);
    },
  },
  'map:surface-finish': {
    inputs: [port('surface', 'map-layer')],
    render: finishSurface,
  },
  'map:architectural-road': {
    inputs: [port('surface', 'map-layer'), optional('centerline', 'object'), heightfield],
    render({ surface, centerline, heightfield }, settings) {
      const layer = finishSurface({ surface }, settings);
      return { ...layer, meshes: [...layer.meshes, ...roadMarkings(centerline, heightfield, settings.options?.marking)] };
    },
  },
  'terrain:noise': {
    inputs: [],
    outputs: [port('heightfield', 'dem-grid')],
    render(_, { options }) {
      const { color, ...noise } = options ?? {};
      const grid = noiseHeightfield(noise);
      return terrainSurface(grid, color);
    },
  },
  'terrain:surface': {
    inputs: [],
    outputs: [port('heightfield', 'dem-grid')],
    render(_, { options: { grid, color } }) {
      return terrainSurface(grid, color);
    },
  },
  'terrain:apron': {
    inputs: [port('heightfield', 'dem-grid')],
    render({ heightfield }, { options }) {
      return { meshes: [terrainApron(heightfield, options)], sources: [] };
    },
  },
  'terrain:place-buildings': {
    inputs: [port('footprints', 'map-layer'), heightfield],
    render: placeBuildings,
  },
  'terrain:projection-map': {
    inputs: [optional('drawing', 'object'), optional('plane', 'object'), heightfield, optional('target', 'object'),
      optional('drawings', 'map-layer'), optional('footprints', 'map-layer')],
    outputs: [port('feature', 'object'), port('geometry', 'object')],
    render: projectLayer,
    moduleSettings({ drawing }, settings) {
      if (drawing == null) return settings;
      const { drawing: _fallback, ...options } = settings.options ?? {};
      return { ...settings, options: { drawing, ...options } };
    },
  },
};

function terrainSurface(grid, color = '#5f7966') {
  const { heightfield, geometry } = evaluateGeometry('geo:heightfield', {}, { grid: nativeHeightGrid(grid) });
  const meshes = geometry.indices.length ? [geometryObject('terrain-surface', geometry, color)] : [];
  return { heightfield, meshes, sources: [] };
}
