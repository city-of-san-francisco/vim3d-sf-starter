import { buildCoastalFloodSim } from './coastal-sim.mjs';

export const missionCreekFloodSimName = 'mission-creek-flood-sim';

export const missionCreekOrigin = [-122.3930, 37.7748];
export const missionCreekBbox = [-122.4015, 37.7695, -122.3865, 37.7795];

// Realistic schematic Mission Creek / Mission Bay terrain (MSL metres) for offline builds:
// China Basin & McCovey Cove deep bay in the NE (-8 to -5 m), Mission Creek channel cutting
// diagonally NE -> SW (0.3 to 0.8 m) between low-lying Mission Bay bay-fill banks (~2.9 to 3.6 m),
// rising gently toward SoMa / Potrero upland edges (~5.5 to 7.5 m).
const fallbackTerrain = {
  datumM: 0,
  grid: {
    columns: 6,
    rows: 6,
    origin: [-748, -522],
    spacing: [264, 222],
    heights: [
      6.8, 5.4, 4.2, 3.6, -2.2, -8.0,
      6.0, 4.5, 3.5, 3.1, 0.6, -5.8,
      5.4, 3.8, 3.2, 0.8, 2.8, 1.5,
      4.8, 3.4, 0.5, 2.9, 3.1, 2.6,
      5.2, 1.8, 2.8, 3.2, 3.5, 3.4,
      6.4, 4.4, 3.8, 4.0, 4.4, 4.6,
    ],
  },
};

export async function buildMissionCreekFloodSim(options = {}) {
  return buildCoastalFloodSim({
    name: missionCreekFloodSimName,
    origin: missionCreekOrigin,
    bbox: missionCreekBbox,
    fallbackTerrain,
    treeOptions: { palmSpecies: true, colors: ['#446c43', '#4e774a', '#58804f'], maxFeatures: 280 },
  }, options);
}
