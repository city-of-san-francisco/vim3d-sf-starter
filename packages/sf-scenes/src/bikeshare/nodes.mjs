import { FLEET_COLORS, stationBeaconHeights } from '@sf-starter/bikeshare';
import { localProjection, scanline } from '../geometry.mjs';
import { eventMeshName } from '../mesh-names.mjs';
import { geometryBounds } from '../meshes.mjs';

const datasetPort = { name: 'dataset', type: 'geojson' };
const buildingsPort = { name: 'buildings', type: 'map-layer', optional: true };

function regularPolygon(x, z, radius, sides, angleOffset = 0) {
  return Array.from({ length: sides }, (_, i) => {
    const angle = angleOffset + i * Math.PI * 2 / sides;
    return [x + radius * Math.cos(angle), z - radius * Math.sin(angle)];
  });
}

function enclosingRoofs(x, z, roofs) {
  return roofs.flatMap(({ min, max, foundation, top }) => (
    x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]
      && scanline(foundation.rings, z).some(([west, east]) => x >= west && x <= east)
      ? [{ foundation, top }] : []
  ));
}

export function buildBikeshareStations(dataset, { projection }, buildings, options = {}) {
  const { prefix = 'station', heights: heightOptions } = options;
  const roofs = (buildings?.meshes ?? []).flatMap(({ geometry, foundation }) => {
    if (!foundation) return [];
    const { min, max } = geometryBounds(geometry);
    return [{ min, max, foundation, top: max[1] }];
  });

  const meshes = [];
  for (const { geometry, properties } of dataset?.features ?? []) {
    const coords = geometry?.coordinates;
    const id = properties?.stationId ?? properties?.[dataset?.source?.id];
    if (geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length < 2
      || !coords.slice(0, 2).every(Number.isFinite) || !id) continue;

    const [x, z] = projection.scene(projection.eastNorth(coords));
    const terrainRoofs = enclosingRoofs(x, z, roofs);
    const roofBase = terrainRoofs.length ? Math.max(...terrainRoofs.map(({ top }) => top)) : 0;
    const seating = terrainRoofs.length ? { terrainRoofs } : { terrainSolidAnchor: [x, z] };
    const stem = eventMeshName(prefix, String(id));
    const capacity = Number(properties.capacity) || 15;
    const padRadius = Math.min(15.5, Math.max(10, 8.2 + Math.sqrt(capacity) * 1.2));
    const h = stationBeaconHeights(properties, heightOptions);

    const pushSegment = (suffix, { radius, sides, angleOffset = 0, baseOffset, height, color, emission, opacity }) => {
      if (!(height > 0)) return;
      const base = roofBase + baseOffset;
      meshes.push({
        name: `${stem}--${suffix}`,
        geometry: { primitive: 'extrude', footprint: regularPolygon(x, z, radius, sides, angleOffset), height, base },
        center: [x, z],
        centerY: base + height / 2,
        ...seating,
        ...(terrainRoofs.length && baseOffset > 0 ? { terrainRoofOffset: baseOffset } : {}),
        color,
        ...(emission ? { emission } : {}),
        ...(opacity !== undefined ? { opacity } : {}),
      });
    };

    pushSegment('pad', {
      radius: padRadius, sides: 8, angleOffset: Math.PI / 8,
      baseOffset: 0, height: h.plinthHeightM, color: FLEET_COLORS.plinth,
    });

    if (properties.state === 'offline') {
      pushSegment('offline', {
        radius: 7.4, sides: 6,
        baseOffset: h.plinthHeightM, height: h.statusHeightM,
        color: FLEET_COLORS.offline, emission: { strength: 0.12 },
      });
      continue;
    }

    if (properties.state === 'empty') {
      pushSegment('empty', {
        radius: 8.6, sides: 4, angleOffset: Math.PI / 4,
        baseOffset: h.plinthHeightM, height: h.statusHeightM,
        color: FLEET_COLORS.empty, emission: { strength: 0.65, pulseHz: 0.75 },
      });
      if (h.docksHeightM > 0) {
        pushSegment('docks', {
          radius: 6.4, sides: 6,
          baseOffset: h.plinthHeightM + h.statusHeightM, height: h.docksHeightM,
          color: FLEET_COLORS.docks, opacity: 0.26,
        });
      }
      continue;
    }

    let cursor = h.plinthHeightM;
    if (h.classicHeightM > 0) {
      pushSegment('classic', {
        radius: 8.8, sides: 6,
        baseOffset: cursor, height: h.classicHeightM,
        color: FLEET_COLORS.classic, emission: { strength: 0.38 },
      });
      cursor += h.classicHeightM;
    }
    if (h.ebikeHeightM > 0) {
      pushSegment('ebike', {
        radius: 7.6, sides: 6,
        baseOffset: cursor, height: h.ebikeHeightM,
        color: FLEET_COLORS.ebike, emission: { strength: 0.58, pulseHz: 0.35 },
      });
      cursor += h.ebikeHeightM;
    }
    if (h.docksHeightM > 0) {
      pushSegment('docks', {
        radius: 6.4, sides: 6,
        baseOffset: cursor, height: h.docksHeightM,
        color: FLEET_COLORS.docks, opacity: 0.3,
      });
      cursor += h.docksHeightM;
    }
    if (properties.state === 'full') {
      pushSegment('full', {
        radius: 9.2, sides: 6,
        baseOffset: cursor, height: 7,
        color: FLEET_COLORS.fullCap, emission: { strength: 0.65, pulseHz: 0.6 },
      });
    }
  }
  return meshes;
}

export const bikeshareLayers = {
  'geo:bikeshare-stations': {
    inputs: [datasetPort, buildingsPort],
    render({ dataset, buildings }, settings) {
      if (!dataset) throw new Error('geo:bikeshare-stations requires a dataset input');
      const frame = settings.projection ? settings : { projection: localProjection(settings.origin) };
      return {
        meshes: buildBikeshareStations(dataset, frame, buildings, settings.options),
        sources: [dataset.id],
      };
    },
  },
};
