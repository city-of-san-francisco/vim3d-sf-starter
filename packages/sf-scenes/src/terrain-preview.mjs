import { createContextRegistry } from '@vim3d/core';
import { groundSampler } from './ground-sampler.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { plinthMesh, seatFoundation, shiftMesh as shift } from './foundation.mjs';
import { parkTopM } from './surface.mjs';

const terrainParkTopM = 0.2;
const projectionMap = createContextRegistry().get('geo').nodeTypes.find(node => node.type === 'geo:projection-map');

export const cityTerrainExtent = {
  bbox: [-122.517, 37.707, -122.355, 37.835],
  terrain: { zoom: 12, spacingM: 110 },
};

export function terrainPlazaShift(ground, anchor) {
  const height = ground?.sampleHeight(...anchor);
  return height == null ? 0 : height + terrainParkTopM - parkTopM;
}

function surfaceOffset(name) {
  if (name.startsWith('shoreline-')) return 0;
  if (name.startsWith('park-')) return terrainParkTopM;
  if (name.startsWith('canopy-')) return 0.45;
  if (name.startsWith('water-')) return 0.75;
  return 1;
}

function projectRibbon(mesh, drawing, ground) {
  const spacing = Math.min(...ground.descriptor.spacing) / 8;
  const width = Math.max(...drawing.sections.map(([[ax, az], [bx, bz]]) => Math.hypot(bx - ax, bz - az)));
  const strips = Math.max(1, Math.ceil(width / spacing));
  const at = ([ax, az], [bx, bz], t) => [ax + (bx - ax) * t, az + (bz - az) * t];
  return Array.from({ length: strips }, (_, i) => ({
    ...mesh,
    name: i ? `${mesh.name}--strip-${i + 1}` : mesh.name,
    geometry: {
      primitive: 'projection-map', spacing, offset: surfaceOffset(mesh.name),
      drawing: { kind: 'ribbon', sections: drawing.sections.map(([a, b]) => [
        at(a, b, i / strips), at(a, b, (i + 1) / strips),
      ]) },
    },
  }));
}

export function terrainGeometry(ground) {
  return { primitive: 'heightfield', grid: ground.descriptor };
}

export function terrainExaggeration(options) {
  const exaggeration = Number(options['terrain-exaggeration'] ?? 1);
  if (!Number.isFinite(exaggeration) || exaggeration < 0) throw new Error('Invalid terrain exaggeration: expected a nonnegative number');
  return exaggeration;
}

export function placeTerrainLayers(dem, base = [], live = [], { shoreline = false, exaggeration = 1 } = {}) {
  const { datumM, tiles, bytes } = dem;
  const grid = shoreline
    ? { ...dem.grid, heights: dem.grid.heights.map(height => Math.max(0.02, height + datumM * exaggeration)) }
    : dem.grid;
  const ground = (!shoreline && dem.ground) || groundSampler(grid);
  const foundations = new Map();
  let projectionGrid;
  const layers = (shoreline ? live : [...base, ...live]).map(layer => {
    const meshes = layer.meshes.flatMap(mesh => {
      const { center, geometry, name, foundation, terrainAnchor, terrainDrawing, projectTerrain } = mesh;
      if (name === groundMeshName) return { ...mesh, geometry: terrainGeometry(ground) };
      if (terrainDrawing) return projectRibbon(mesh, terrainDrawing, ground);
      if (terrainAnchor) return shift(mesh, terrainPlazaShift(ground, terrainAnchor));
      if (foundation) {
        let plinth = null;
        if (!foundations.has(foundation)) {
          const seat = seatFoundation(ground, foundation);
          foundations.set(foundation, seat.height);
          plinth = plinthMesh(foundation, seat);
        }
        const height = foundations.get(foundation);
        const placed = height === null ? mesh : shift(mesh, height - foundation.base);
        return plinth ? [placed, { ...plinth, feature: mesh.feature }] : placed;
      }
      if (geometry?.primitive === 'extrude') {
        const base = ground.footprintBase(geometry.footprint);
        return base === null ? mesh : { ...mesh, geometry: { ...geometry, base } };
      }
      if (/^(canopy-tree-|tree-)/.test(name)) {
        const height = ground.sampleHeight(...center);
        return height === null ? [] : shift(mesh, height);
      }
      if (!geometry?.positions) return mesh;
      const offset = surfaceOffset(name);
      const projectHeight = projectTerrain ? (x, z) => {
        projectionGrid ??= Object.freeze(ground.descriptor);
        return projectionMap.evaluate({
          path: `/geo/${name}`, props: { drawing: { kind: 'point', position: [x, z] }, offset },
          inputs: { heightfield: projectionGrid },
        }).feature.position[1];
      } : undefined;
      const surface = ground.drapeSurface(geometry, offset, projectHeight);
      return surface ? { ...mesh, geometry: surface } : [];
    });
    return { ...layer, meshes };
  });
  if (shoreline && !layers.some(layer => layer.meshes.some(mesh => mesh.name.startsWith('shoreline-')))) {
    throw new Error('Terrain requires a shoreline');
  }
  return { layers: shoreline ? [...base, ...layers] : layers, grid, ground, datumM, tiles, bytes };
}
