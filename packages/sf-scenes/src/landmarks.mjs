import { cityHallModel } from './city-hall.mjs';
import { coitTowerModel } from './coit-tower.mjs';
import { ferryBuildingModel } from './ferry-building.mjs';
import { scanline } from './geometry.mjs';
import { potreroPowerStationAnchor, potreroPowerStationModel } from './potrero-power-station.mjs';

export const landmarkModels = Object.freeze({
  'city-hall': { buildingIds: ['201006.0000041'], lods: [0, 1, 2, 3], build: cityHallModel },
  'coit-tower': { anchor: [-122.405833, 37.80238], lods: [0, 1, 2, 3], build: coitTowerModel },
  'ferry-building': { buildingIds: ['201006.0000058'], lods: [0, 1, 2, 3], build: ferryBuildingModel },
  'potrero-power-station': { anchor: potreroPowerStationAnchor, lods: [1], build: potreroPowerStationModel },
});

export function matchesLandmarkFootprint(model, id, rings, projection) {
  if (!model.anchor) return model.buildingIds.includes(id);
  const [x, y] = projection.eastNorth(model.anchor);
  return scanline(rings, y).some(([west, east]) => west <= x && x <= east);
}

export function landmarkLod(id, lod) {
  const model = Object.hasOwn(landmarkModels, id) ? landmarkModels[id] : undefined;
  if (!model?.lods.includes(lod)) {
    throw new Error(`Unknown landmark or LOD: ${id}=${lod}`);
  }
  return lod;
}
