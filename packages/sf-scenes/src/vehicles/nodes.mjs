import { heightSampler } from '../arch/heightfield.mjs';
import { geometryObject } from '../arch/building-base.mjs';
import { facetedBox, transformMesh } from '../characters/mesh.mjs';
import { SHOWCASE_LINEUP } from './catalog.mjs';
import { buildVehicle, buildVehicleLineup } from './vehicle.mjs';

const optional = (name, type) => ({ name, type, optional: true });

function stageFoundation(widthM, depthM, baseY, centerZ = 0) {
  const hw = widthM / 2;
  const z0 = centerZ - depthM / 2;
  const z1 = centerZ + depthM / 2;
  return { rings: [[[-hw, z0], [hw, z0], [hw, z1], [-hw, z1], [-hw, z0]]], base: baseY };
}

function buildNeutralStage({ widthM = 34, depthM = 24, baseY = 0, floorColor = '#b8b6b0' } = {}) {
  const geom = transformMesh(facetedBox(widthM, 0.2, depthM, { origin: 'bottom' }), { translate: [0, baseY - 0.2, 0] });
  return [{ ...geometryObject('studio-floor', geom, floorColor), roughness: 0.96, foundation: stageFoundation(widthM, depthM, baseY) }];
}

/** Angled-parking street stage: asphalt lot, painted bay lines, curb and sidewalk behind. */
function buildStreetStage({
  widthM = 30,
  depthM = 16,
  baseY = 0,
  bays = 6,
  bayPitchM = 3.5,
  bayCenterX = 0,
  bayYawDeg = 28,
  asphaltColor = '#3f444c',
  lineColor = '#d8d2bf',
  curbColor = '#9b958b',
  sidewalkColor = '#c4beb3',
} = {}) {
  const foundation = stageFoundation(widthM, depthM + 4, baseY, -2);
  const meshes = [];
  const addBox = (name, [w, h, d], [x, y, z], color, rotate) => {
    const geom = transformMesh(facetedBox(w, h, d, { origin: 'bottom' }), { translate: [x, y, z], rotate });
    meshes.push({ ...geometryObject(name, geom, color), roughness: 0.95, foundation });
  };
  addBox('street-asphalt', [widthM, 0.2, depthM], [0, baseY - 0.2, 0], asphaltColor);
  addBox('street-curb', [widthM, 0.17, 0.3], [0, baseY, -depthM / 2 + 3.2], curbColor);
  addBox('street-sidewalk', [widthM, 0.15, 4], [0, baseY, -depthM / 2 + 1.05], sidewalkColor);
  for (let i = 0; i <= bays; i++) {
    const x = bayCenterX + (i - bays / 2) * bayPitchM;
    addBox(`street-bay-line-${i + 1}`, [0.1, 0.006, 5.6], [x, baseY, -0.6], lineColor, [0, bayYawDeg, 0]);
  }
  return meshes;
}

export const vehicleLayers = {
  'gen:vehicle': {
    inputs: [optional('heightfield', 'dem-grid')],
    render({ heightfield }, { options = {} }, _materials, id) {
      const position = options.position ?? [0, 0];
      const sampler = heightfield ? heightSampler(heightfield) : null;
      const baseY = options.baseY ?? (sampler ? (sampler.sampleHeight(position[0], position[1]) ?? 0) : 0);
      const { meshes } = buildVehicle({ ...options, id: options.id ?? id ?? options.archetype ?? 'vehicle', baseY });
      return { meshes, sources: [] };
    },
  },
  'gen:vehicle-lineup': {
    inputs: [optional('heightfield', 'dem-grid')],
    render({ heightfield }, { options = {} }) {
      const vehicles = options.vehicles ?? SHOWCASE_LINEUP;
      const sampler = heightfield ? heightSampler(heightfield) : null;
      const sampleHeight = sampler ? (x, z) => sampler.sampleHeight(x, z) : undefined;
      const baseY = options.baseY ?? 0;
      const { meshes } = buildVehicleLineup(vehicles, { baseY, sampleHeight });
      let stageMeshes = [];
      if (options.stage) {
        const stageOpts = typeof options.stage === 'object' ? options.stage : {};
        const style = typeof options.stage === 'string' ? options.stage : (stageOpts.style ?? 'neutral');
        stageMeshes = style === 'street'
          ? buildStreetStage({ ...stageOpts, baseY })
          : buildNeutralStage({ ...stageOpts, baseY });
      }
      return { meshes: [...stageMeshes, ...meshes], sources: [] };
    },
  },
};
