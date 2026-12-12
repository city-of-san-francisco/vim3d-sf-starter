import { localProjection } from '../../src/geometry.mjs';

export const origin = [-122.4004, 37.7934];
export const bounds = [-122.416, 37.778, -122.384, 37.810];
const projection = localProjection(origin);
export const project = coordinate => projection.scene(projection.eastNorth(coordinate));
export const landmarks = [
  { id: 'ferry-building', name: 'Ferry Building', access: [-122.39434, 37.79553], height: 72, size: [196, 34] },
  { id: 'salesforce-tower', name: 'Salesforce Tower', access: [-122.39664, 37.79005], height: 326, size: [54, 55] },
  { id: 'transamerica-pyramid', name: 'Transamerica Pyramid', access: [-122.40295, 37.79549], height: 260, size: [48, 48] },
  { id: 'coit-tower', name: 'Coit Tower', access: [-122.40605, 37.80252], height: 64, size: [14, 14] },
  { id: '181-fremont', name: '181 Fremont', access: [-122.39569, 37.78953], height: 245, size: [42, 44] },
  { id: '345-california', name: '345 California Center', access: [-122.40052, 37.79299], height: 213, size: [57, 42] },
  { id: '555-california', name: '555 California Street', access: [-122.40386, 37.79176], height: 237, size: [67, 43] },
  { id: 'one-rincon-hill', name: 'One Rincon Hill', access: [-122.39222, 37.78623], height: 195, size: [34, 32] },
];
