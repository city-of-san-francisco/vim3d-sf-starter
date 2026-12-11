import { heightSampler } from '../arch/heightfield.mjs';
import { geometryObject } from '../arch/building-base.mjs';
import { characterSceneMeshes } from './animation.mjs';
import { SHOWCASE_LINEUP } from './catalog.mjs';
import { buildCharacter, buildCharacterLineup } from './character.mjs';
import { CharacterAsset } from './character-asset.mjs';
import { facetedBox, transformMesh } from './mesh.mjs';

const optional = (name, type) => ({ name, type, optional: true });

function stageFoundation(widthM, depthM, baseY) {
  const hw = widthM / 2;
  const hd = depthM / 2;
  return {
    rings: [[[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]]],
    base: baseY,
  };
}

function buildNeutralStage(options = {}) {
  const {
    widthM = 22,
    depthM = 18,
    baseY = 0,
    floorColor = '#b8b6b0',
  } = options;
  const geom = transformMesh(facetedBox(widthM, 0.2, depthM, { origin: 'bottom' }), { translate: [0, baseY - 0.2, 0] });
  const foundation = stageFoundation(widthM, depthM, baseY);
  return [{ ...geometryObject('studio-floor', geom, floorColor), roughness: 0.96, foundation }];
}

function buildPlazaStage(options = {}) {
  const {
    widthM = 12,
    depthM = 6.5,
    baseY = 0,
    plazaColor = '#c4beb3',
    curbColor = '#9b958b',
    streetColor = '#3f444c',
    benchColor = '#8f6b49',
    metalColor = '#495058',
  } = options;

  const foundation = stageFoundation(widthM, depthM, baseY);
  const meshes = [];
  const addBox = (name, [w, h, d], [x, y, z], color, finish = {}) => {
    const geom = transformMesh(facetedBox(w, h, d, { origin: 'bottom' }), { translate: [x, y, z] });
    meshes.push({ ...geometryObject(name, geom, color), ...finish, foundation });
  };

  addBox('plaza-sidewalk', [widthM, 0.18, depthM], [0, baseY - 0.18, -0.4], plazaColor, { roughness: 0.94 });
  addBox('plaza-curb', [widthM, 0.16, 0.24], [0, baseY - 0.16, depthM / 2 - 0.4 + 0.12], curbColor, { roughness: 0.92 });
  addBox('plaza-street', [widthM + 4, 0.08, 4.0], [0, baseY - 0.22, depthM / 2 + 1.6], streetColor, { roughness: 0.96 });
  addBox('plaza-planter-wall', [widthM, 0.42, 0.45], [0, baseY, -depthM / 2 - 0.25], curbColor, { roughness: 0.92 });
  addBox('plaza-planter-soil', [widthM - 0.4, 0.34, 0.9], [0, baseY, -depthM / 2 - 0.9], '#566b4c', { roughness: 0.96 });

  for (const [idx, [bx, side]] of [[-widthM * 0.43, 'left'], [widthM * 0.43, 'right']].entries()) {
    addBox(`plaza-bollard-${side}`, [0.18, 0.85, 0.18], [bx, baseY, depthM / 2 - 0.72], metalColor, {
      roughness: 0.65, metalness: 0.3,
    });
    addBox(`plaza-bollard-cap-${idx + 1}`, [0.21, 0.05, 0.21], [bx, baseY + 0.85, depthM / 2 - 0.72], '#c4a45a', {
      roughness: 0.55, metalness: 0.4,
    });
  }

  const benchZ = -2.25;
  addBox('plaza-bench-seat', [2.4, 0.08, 0.48], [0, baseY + 0.42, benchZ], benchColor, { roughness: 0.9 });
  addBox('plaza-bench-back', [2.4, 0.34, 0.07], [0, baseY + 0.56, benchZ - 0.22], benchColor, { roughness: 0.9 });
  for (const [i, lx] of [-0.95, 0.95].entries()) {
    addBox(`plaza-bench-leg-${i + 1}`, [0.09, 0.42, 0.44], [lx, baseY, benchZ], metalColor, {
      roughness: 0.6, metalness: 0.35,
    });
  }

  return meshes;
}

export const characterLayers = {
  'gen:character': {
    inputs: [optional('heightfield', 'dem-grid')],
    render({ heightfield }, { options = {} }, _materials, id) {
      const { time = 0, ...character } = options;
      const spec = { ...character, id: options.id ?? id ?? options.archetype ?? 'character' };
      const asset = options.seed !== undefined || options.behavior !== undefined;
      const sampler = heightfield && spec.baseY == null ? heightSampler(heightfield) : null;
      const sampleHeight = sampler ? (x, z) => sampler.sampleHeight(x, z) : undefined;
      const meshes = asset ? characterSceneMeshes(new CharacterAsset(spec), time, sampleHeight) : buildCharacter({
        ...spec, baseY: spec.baseY ?? sampleHeight?.(...(spec.position ?? [0, 0])) ?? 0,
      }).meshes;
      return { meshes: meshes.map(mesh => ({ ...mesh, fixedCharacter: true })), sources: [] };
    },
  },
  'gen:character-lineup': {
    inputs: [optional('heightfield', 'dem-grid')],
    render({ heightfield }, { options = {} }) {
      const characters = options.characters ?? SHOWCASE_LINEUP;
      const sampler = heightfield ? heightSampler(heightfield) : null;
      const sampleHeight = sampler ? (x, z) => sampler.sampleHeight(x, z) : undefined;
      const { meshes } = buildCharacterLineup(characters, {
        baseY: options.baseY ?? 0,
        sampleHeight,
      });
      let stageMeshes = [];
      if (options.stage) {
        const stageOpts = typeof options.stage === 'object' ? options.stage : {};
        const style = typeof options.stage === 'string' ? options.stage : (stageOpts.style ?? 'neutral');
        stageMeshes = style === 'plaza'
          ? buildPlazaStage({ ...stageOpts, baseY: options.baseY ?? 0 })
          : buildNeutralStage({ ...stageOpts, baseY: options.baseY ?? 0 });
      }
      return { meshes: [...stageMeshes, ...meshes.map(mesh => ({ ...mesh, fixedCharacter: true }))], sources: [] };
    },
  },
};
