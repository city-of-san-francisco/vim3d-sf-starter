import { buildCoastalFloodSim } from './coastal-sim.mjs';

export const marinaFloodSimName = 'marina-flood-sim';

export const marinaOrigin = [-122.4410, 37.8040];
export const marinaBbox = [-122.4510, 37.7985, -122.4310, 37.8085];

// Realistic schematic Marina District terrain (MSL metres) for offline builds:
// deep San Francisco Bay in the north (-12 to -3 m) meeting the Marina Yacht Harbor & seawall
// (~2.0 to 3.5 m), extending across the low-lying 1915 Panama-Pacific bay-fill flats and Palace
// of Fine Arts Lagoon (~2.8 to 4.2 m), then climbing sharply up Cow Hollow / Pacific Heights (9 to 20 m).
const fallbackTerrain = {
  datumM: 0,
  grid: {
    columns: 6,
    rows: 6,
    origin: [-880, -500],
    spacing: [352, 222],
    heights: [
      -10.5, -11.8, -12.4, -11.0, -9.5, -8.2,
      1.9, 2.1, 3.1, 3.4, 3.5, -2.0,
      2.8, 3.4, 3.7, 3.8, 3.8, 4.6,
      3.4, 3.9, 4.2, 4.3, 4.5, 6.2,
      6.5, 7.2, 7.8, 8.6, 9.8, 12.4,
      13.0, 14.5, 16.0, 17.8, 19.2, 20.8,
    ],
  },
};

export async function buildMarinaFloodSim(options = {}) {
  return buildCoastalFloodSim({
    name: marinaFloodSimName,
    origin: marinaOrigin,
    bbox: marinaBbox,
    fallbackTerrain,
    treeOptions: { palmSpecies: true, colors: ['#446c43', '#4e774a', '#58804f'], maxFeatures: 300 },
  }, options);
}
