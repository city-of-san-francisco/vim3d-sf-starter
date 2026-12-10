import { cityHallModel } from './city-hall.mjs';
import { coitTowerModel } from './coit-tower.mjs';
import { ferryBuildingModel } from './ferry-building.mjs';
import { frontierTowerAnchor, frontierTowerModel } from './frontier-tower.mjs';
import { scanline } from './geometry.mjs';
import { potreroPowerStationAnchor, potreroPowerStationModel } from './potrero-power-station.mjs';
import {
  fiveFiftyFiveCaliforniaAnchor, fiveFiftyFiveCaliforniaModel,
  oneEightyOneFremontAnchor, oneEightyOneFremontModel,
  oneRinconHillAnchor, oneRinconHillModel,
  salesforceTowerAnchor, salesforceTowerModel,
  threeFortyFiveCaliforniaAnchor, threeFortyFiveCaliforniaModel,
  transamericaPyramidAnchor, transamericaPyramidModel,
} from './skyline-landmarks.mjs';

export const landmarkModels = Object.freeze({
  'city-hall': { anchor: [-122.419375, 37.779267], lods: [0, 1, 2, 3], build: cityHallModel },
  'coit-tower': { anchor: [-122.405833, 37.80238], lods: [0, 1, 2, 3], build: coitTowerModel },
  'ferry-building': { anchor: [-122.393599, 37.795445], lods: [0, 1, 2, 3], build: ferryBuildingModel },
  'frontier-tower': { anchor: frontierTowerAnchor, lods: [1], build: frontierTowerModel },
  'potrero-power-station': { anchor: potreroPowerStationAnchor, lods: [1], build: potreroPowerStationModel },
  'salesforce-tower': { anchor: salesforceTowerAnchor, lods: [0, 1, 2, 3], build: salesforceTowerModel },
  'transamerica-pyramid': { anchor: transamericaPyramidAnchor, lods: [0, 1, 2, 3], build: transamericaPyramidModel },
  '181-fremont': { anchor: oneEightyOneFremontAnchor, lods: [0, 1, 2, 3], build: oneEightyOneFremontModel },
  '555-california': { anchor: fiveFiftyFiveCaliforniaAnchor, lods: [0, 1, 2, 3], build: fiveFiftyFiveCaliforniaModel },
  '345-california': { anchor: threeFortyFiveCaliforniaAnchor, lods: [0, 1, 2, 3], build: threeFortyFiveCaliforniaModel },
  'one-rincon-hill': { anchor: oneRinconHillAnchor, lods: [0, 1, 2, 3], build: oneRinconHillModel },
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
