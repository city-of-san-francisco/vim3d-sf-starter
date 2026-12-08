import { extent, localProjection } from '../geometry.mjs';
import { buildParcelOutlines } from './parcels.mjs';
import { buildShipyardLandmarks } from './shipyard.mjs';
import {
  buildCriticalInfrastructure,
  buildFloodLine,
  buildFloodSurface,
  buildFloodZones,
  buildSeawallAlignment,
} from './surface.mjs';

const datasetPort = { name: 'dataset', type: 'geojson' };

function frameFromSettings({ origin, bbox: [west, south, east, north] }) {
  const projection = localProjection(origin);
  const bounds = extent([[west, south], [west, north], [east, south], [east, north]].map(projection.eastNorth));
  return { origin, projection, bounds };
}

export const floodLayers = {
  'geo:flood-surface': {
    inputs: [],
    render(_, settings) {
      return {
        meshes: buildFloodSurface(frameFromSettings(settings), settings.options ?? {}),
        sources: [],
      };
    },
  },
  'geo:flood-zones': {
    inputs: [datasetPort],
    render({ dataset }, settings) {
      if (!dataset) throw new Error('geo:flood-zones requires a dataset input');
      return {
        meshes: buildFloodZones(dataset, frameFromSettings(settings), settings.options ?? {}),
        sources: [dataset.id],
      };
    },
  },
  'geo:flood-line': {
    inputs: [datasetPort],
    render({ dataset }, settings) {
      if (!dataset) throw new Error('geo:flood-line requires a dataset input');
      return {
        meshes: buildFloodLine(dataset, frameFromSettings(settings), settings.options ?? {}),
        sources: [dataset.id],
      };
    },
  },
  'geo:seawall-alignment': {
    inputs: [],
    render(_, settings) {
      return {
        meshes: buildSeawallAlignment(frameFromSettings(settings), settings.options ?? {}),
        sources: [],
      };
    },
  },
  'geo:critical-infrastructure': {
    inputs: [],
    render(_, settings) {
      return {
        meshes: buildCriticalInfrastructure(frameFromSettings(settings), settings.options ?? {}),
        sources: [],
      };
    },
  },
  'geo:parcel-outlines': {
    inputs: [],
    render(_, settings) {
      return {
        meshes: buildParcelOutlines(frameFromSettings(settings), settings.options ?? {}),
        sources: [],
      };
    },
  },
  'geo:shipyard-landmarks': {
    inputs: [],
    render(_, settings) {
      return {
        meshes: buildShipyardLandmarks(frameFromSettings(settings), settings.options ?? {}),
        sources: [],
      };
    },
  },
};
