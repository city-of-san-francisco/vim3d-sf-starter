import { cityHallModel } from './city-hall.mjs';
import { coitTowerModel } from './coit-tower.mjs';
import { ferryBuildingModel } from './ferry-building.mjs';

export const landmarkModels = Object.freeze({
  'city-hall': { buildingIds: ['201006.0000041'], lods: [0, 1, 2, 3], build: cityHallModel },
  'coit-tower': { buildingIds: ['201006.0006230'], lods: [0, 1, 2, 3], build: coitTowerModel },
  'ferry-building': { buildingIds: ['201006.0000058'], lods: [0, 1, 2, 3], build: ferryBuildingModel },
});

export function landmarkLod(id, lod) {
  const model = Object.hasOwn(landmarkModels, id) ? landmarkModels[id] : undefined;
  if (!model?.lods.includes(lod)) {
    throw new Error(`Unknown landmark or LOD: ${id}=${lod}`);
  }
  return lod;
}
