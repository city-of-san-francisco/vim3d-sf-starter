import { MeshStandardMaterial, RepeatWrapping, ReplaceStencilOp, SRGBColorSpace, TextureLoader } from 'three';
import catalog from '../materials/catalog.json' with { type: 'json' };
import { featureSeed } from './map-features.mjs';

const facades = [
  'stone-facade', 'brick-facade', 'hps-painted-concrete-plain',
  'hps-steel-sash-windows', 'hps-glazing-curtainwall-blue',
];
const groundCoverage = {
  stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp, stencilZFail: ReplaceStencilOp,
};

export function createCityDriveMaterials({
  loader = typeof document === 'undefined' ? undefined : new TextureLoader(), onChange,
} = {}) {
  const textures = new Set();
  const materials = [];

  function make(params, key) {
    const material = new MeshStandardMaterial({ roughness: 1, ...params });
    materials.push(material);
    if (loader && key) {
      const map = loader.load(`/materials/${catalog[key].baseColorTexture}`, onChange, undefined, () => {
        material.map = null;
        material.needsUpdate = true;
        onChange?.();
      });
      map.wrapS = map.wrapT = RepeatWrapping;
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 4;
      material.map = map;
      textures.add(map);
    }
    return material;
  }

  const buildings = facades.map(key => ({
    material: make({ color: catalog[key].color }, key), tileSize: catalog[key].tileSizeM,
  }));
  return {
    ground: make({ vertexColors: true, ...groundCoverage }, 'grass'),
    water: make({ vertexColors: true, ...groundCoverage }),
    road: make({ color: '#a7a9ad', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }, 'asphalt'),
    buildingFor: id => buildings[featureSeed(id) % buildings.length],
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

export const groundTileSize = catalog.grass.tileSizeM;
export const roadTileSize = catalog.asphalt.tileSizeM;

export function tileUVs(positions, tileSize, wallVertices = 0) {
  const uvs = new Float32Array(positions.length / 3 * 2);
  for (let i = 0; i < wallVertices; i += 6) {
    const length = Math.hypot(positions[i * 3 + 3] - positions[i * 3], positions[i * 3 + 5] - positions[i * 3 + 2]);
    for (let j = 0; j < 6; j++) {
      uvs[(i + j) * 2] = (j === 1 || j === 2 || j === 5 ? length : 0) / tileSize;
      uvs[(i + j) * 2 + 1] = positions[(i + j) * 3 + 1] / tileSize;
    }
  }
  for (let i = wallVertices; i < positions.length / 3; i++) {
    uvs[i * 2] = positions[i * 3] / tileSize;
    uvs[i * 2 + 1] = -positions[i * 3 + 2] / tileSize;
  }
  return uvs;
}
