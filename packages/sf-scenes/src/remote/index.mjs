import { loadEpt } from './ept.mjs';
import { loadNaip, naipSource } from './naip.mjs';

// Loaders that read public rasters and point clouds; scene builds on Node inject them into the map graph.
export const remoteLoaders = { naip: loadNaip, naipSource, ept: loadEpt };
