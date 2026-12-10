import { Heightfield } from '@vim3d/core';
import { createExtrudeGeometry, createMeshGeometry } from '@vim3d/threejs/esm/geometry.js';
import { readTerrarium } from '@vim3d/tiles';
import { Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cityDriveBbox, cityDriveBounds, cityDriveOrigin } from './city-drive-config.mjs';
import { driveTileKey, streamDriveTiles } from './city-drive-tiles.mjs';
import { terrariumUrl } from './dem.mjs';
import { extent, localProjection } from './geometry.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { buildLayers } from './layers.mjs';
import { buildRibbons } from './map-features.mjs';
import { loadDataSf, sources } from './sources.mjs';

const projection = localProjection(cityDriveOrigin);
const [lon, lat] = cityDriveOrigin;
const buildingsId = 'building-footprints';
const streetsId = 'street-centerlines';
const groundColor = new Color('#a89972');
const waterColor = new Color('#4d8589');
const buildingColors = ['#c5b79c', '#ded0b8', '#c4a48c', '#a8afb0', '#b0ac9e'].map(color => new Color(color));
const streetLift = 0.055;
const wheelClearance = streetLift + 0.025;

function dataBounds([west, south, east, north]) {
  const pad = 10;
  const bbox = extent([
    [west - pad, south - pad], [west - pad, north + pad],
    [east + pad, south - pad], [east + pad, north + pad],
  ].map(projection.wgs84));
  return bbox.map((value, i) => i < 2 ? Math.max(value, cityDriveBbox[i]) : Math.min(value, cityDriveBbox[i]));
}

export async function readDriveTile({ bounds }, signal, flat, {
  readElevation = readTerrarium, readFeatures = loadDataSf,
} = {}) {
  const bbox = dataBounds(bounds);
  const features = id => bbox[0] < bbox[2] && bbox[1] < bbox[3]
    ? readFeatures(id, bbox, { signal, maxFeatures: 1500, maxPositions: 100_000 }) : [];
  const entries = await Promise.allSettled([
    flat ? null : readElevation({ url: terrariumUrl, origin: { lon, lat, elevation: 0 },
      sceneBounds: bounds, zoom: 14, spacing: 8, maxTiles: 8 }, { signal }),
    features(buildingsId), features(streetsId),
  ]);
  const labels = ['terrain', 'buildings', 'streets'];
  return {
    ...Object.fromEntries(entries.map((entry, i) => [labels[i], entry.value ?? (i ? [] : null)])),
    warnings: entries.flatMap((entry, i) => entry.status === 'rejected' ? [`${labels[i]} unavailable`]
      : i && entry.value.length >= 1500 ? [`${labels[i]} capped`] : []),
  };
}

const meshGeometry = ({ positions, indices, uvs, normals, smooth }) =>
  createMeshGeometry(positions, indices, uvs, normals, smooth);

function colorize(geometry, colorAt) {
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) colorAt(positions.getY(i)).toArray(colors, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function batches(parent, parts, material) {
  const indexed = parts.filter(part => part.index);
  const nonIndexed = parts.filter(part => !part.index);
  for (const batch of [indexed, nonIndexed]) {
    if (!batch.length) continue;
    const geometry = mergeGeometries(batch);
    for (const part of batch) part.dispose();
    parent.add(new Mesh(geometry, material));
  }
}

export function buildDriveTile({ key, bounds }, { terrain, buildings, streets, warnings }, materials) {
  const [west, south, east, north] = bounds;
  const grid = terrain?.grid ?? { extent: bounds, columns: 2, rows: 2, heights: [0, 0, 0, 0] };
  const { columns, rows } = grid;
  const field = new Heightfield(grid);
  const sampler = groundSampler({ columns, rows, origin: [west, south],
    spacing: [(east - west) / (columns - 1), (north - south) / (rows - 1)], heights: grid.heights });
  const heightAt = (x, z) => field.sampleHeight(x, z);
  const elevation = meshGeometry(field.mesh());
  const tile = new Group();
  tile.name = `drive-tile-${key}`;
  tile.add(new Mesh(colorize(elevation, y => terrain && y + terrain.datum <= 0.15 ? waterColor : groundColor),
    materials.ground));

  const frameBounds = [west, -north, east, -south];
  const features = buildings.flatMap(feature => {
    const { geometry } = feature;
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
    return polygons.flatMap(coordinates => {
      const first = coordinates[0]?.[0];
      if (!first || driveTileKey(...projection.scene(projection.eastNorth(first))) !== key) return [];
      return [{ ...feature, geometry: { type: 'Polygon', coordinates } }];
    });
  });
  const shells = buildLayers({ heightScale: 1 }, projection, frameBounds, [{
    layer: { kind: 'buildings', source: buildingsId, fallbackHeightM: 8, color: '#c5b79c' },
    features, source: sources[buildingsId],
  }], {}, undefined, { ground: false });
  const walls = shells.map(({ geometry, foundation, center, feature }) => {
    // Extend the foundation to the lowest sampled point; roofs stay level on slopes.
    const bottom = sampler.footprintBase(foundation.rings[0]) ?? heightAt(...center) ?? 0;
    const mesh = geometry.primitive === 'extrude'
      ? createExtrudeGeometry(geometry.footprint, geometry.height, geometry.base)
      : meshGeometry(geometry);
    mesh.translate(0, bottom - foundation.base, 0);
    const color = buildingColors[Number(features[feature.index].properties[sources[buildingsId].id]) % buildingColors.length]
      ?? buildingColors[0];
    return colorize(mesh, () => color);
  });
  batches(tile, walls, materials.building);

  const ribbons = buildRibbons({ id: streetsId, source: sources[streetsId], features: streets },
    { origin: cityDriveOrigin, bounds: frameBounds }, { color: '#6c6870', widthM: 9 }, {});
  const roads = ribbons.map(({ geometry }) => sampler.drapeSurface(geometry, streetLift)).filter(Boolean);
  batches(tile, roads.map(meshGeometry), materials.road);
  return { tile, heightAt, warnings, terrainLoaded: Boolean(terrain) };
}

export function createCityDriveWorld(scene, { radius, flat, onChange, onError }) {
  const materials = {
    ground: new MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    building: new MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    road: new MeshStandardMaterial({ color: '#6c6870', roughness: 1, polygonOffset: true,
      polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };
  const layer = new Group();
  layer.name = 'city-drive-tiles';
  scene.add(layer);
  const cells = streamDriveTiles({
    bounds: cityDriveBounds, radius, onError,
    async load(cell, signal) {
      const data = await readDriveTile(cell, AbortSignal.any([signal, AbortSignal.timeout(20_000)]), flat);
      signal.throwIfAborted();
      const result = buildDriveTile(cell, data, materials);
      layer.add(result.tile);
      return result;
    },
    remove({ tile }) {
      tile.removeFromParent();
      for (const mesh of tile.children) mesh.geometry.dispose();
    },
    onChange,
  });
  const [west, south, east, north] = cityDriveBounds;
  return {
    update: cells.update,
    get status() {
      return { loaded: cells.size, pending: cells.pending,
        degraded: layer.children.filter(tile => cells.get(tile.name.slice('drive-tile-'.length))?.warnings.length).length };
    },
    surfaceAt(x, z) {
      if (x < west || x >= east || z < south || z >= north) return undefined;
      const cell = cells.get(driveTileKey(x, z));
      const y = cell?.terrainLoaded ? cell.heightAt(x, z) : undefined;
      return y == null ? 0 : y + wheelClearance;
    },
    dispose() {
      cells.dispose();
      layer.removeFromParent();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
