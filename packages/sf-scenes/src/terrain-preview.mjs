import { createContextRegistry } from '@constructive-3d/core';
import { buildDepthBandedFloodMeshes, resolveInfrastructureRisk } from './flood/surface.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { plinthMesh, seatFoundation, shiftMesh as shift } from './foundation.mjs';
import { mergedGeometry } from './landmark-shapes.mjs';
import { ringArea, surfaceMesh } from './meshes.mjs';
import { rod } from './plaza.mjs';
import { parkTopM, terrainParkTopM } from './surface.mjs';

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

function drapeWalls(ring, topM, bottomM, ground) {
  return ring.flatMap(([x, z], i) => {
    const [nextX, nextZ] = ring[(i + 1) % ring.length];
    const edge = ground.drapeCurve([[x, 0, z], [nextX, 0, nextZ]], { offset: topM, onMissing: 'omit' });
    if (!edge || edge.length < 2) return [];
    return [{
      positions: edge.flatMap(([x, y, z]) => [x, y, z, x, y - topM + bottomM, z]),
      indices: edge.slice(1).flatMap((_, i) => {
        const a = i * 2, b = a + 2;
        return [a, b, a + 1, b, b + 1, a + 1];
      }),
    }];
  });
}

function drapeSlab({ footprint, height }, offset, ground) {
  const cap = ground.drapeSurface(surfaceMesh([footprint], 0), offset);
  if (!cap) return null;
  const bottom = {
    positions: cap.positions.map((value, i) => i % 3 === 1 ? value - height : value),
    indices: [...cap.indices].reverse(),
  };
  const ring = ringArea(footprint) < 0 ? [...footprint].reverse() : footprint;
  return mergedGeometry([cap, bottom, ...drapeWalls(ring, offset, offset - height, ground)]);
}

function drapeEnvelope({ rings, topM, bottomM = 0, part }, ground) {
  if (part === 'cap') return ground.drapeSurface(surfaceMesh(rings, 0), topM);
  const walls = rings.flatMap((ring, i) => {
    const outward = (ringArea(ring) < 0) === (i === 0) ? [...ring].reverse() : ring;
    return drapeWalls(outward, topM, bottomM, ground);
  });
  return walls.length ? mergedGeometry(walls) : null;
}

function drapeLedge({ outer, inner, baseM, topM }, ground) {
  const cap = ground.drapeSurface(surfaceMesh([outer, inner], topM), topM);
  if (!cap) return null;
  const outside = ringArea(outer) < 0 ? [...outer].reverse() : outer;
  const inside = ringArea(inner) > 0 ? [...inner].reverse() : inner;
  return mergedGeometry([cap, ...drapeWalls(outside, topM, baseM, ground), ...drapeWalls(inside, topM, baseM, ground)]);
}

function seatSolidParts(mesh, parts, ground) {
  const { geometry } = mesh;
  const positions = [...geometry.positions];
  let start = 0;
  for (const { anchor, vertexCount } of parts) {
    const delta = ground.sampleHeight(...anchor) ?? 0;
    const end = start + 3 * vertexCount;
    for (let i = start + 1; i < end; i += 3) positions[i] += delta;
    start = end;
  }
  return { ...mesh, geometry: { ...geometry, positions } };
}

function seatVertices(geometry, ground) {
  const { positions } = geometry;
  return { ...geometry, positions: positions.map((value, i) => i % 3 === 1
    ? value + (ground.sampleHeight(positions[i - 1], positions[i + 1]) ?? 0) : value) };
}

function seatGradeParts(geometry, parts, ground) {
  let vertexStart = 0, indexStart = 0;
  return mergedGeometry(parts.flatMap(({ vertexCount, indexCount, topM, rail }) => {
    const part = {
      primitive: 'mesh',
      positions: geometry.positions.slice(vertexStart * 3, (vertexStart + vertexCount) * 3),
      indices: geometry.indices.slice(indexStart, indexStart + indexCount).map(i => i - vertexStart),
    };
    vertexStart += vertexCount;
    indexStart += indexCount;
    if (rail) {
      const { a, b, radius } = rail;
      const points = ground.drapeCurve([a, b], { offset: a[1], onMissing: 'omit' });
      return points?.slice(1).flatMap((point, i) => point.some((n, j) => n !== points[i][j])
        ? [rod(points[i], point, radius)] : []) ?? [];
    }
    if (topM === undefined) return [seatVertices(part, ground)];
    const surface = ground.drapeSurface(part, topM);
    return surface ? [surface] : [];
  }));
}

export function terrainGeometry(ground) {
  return { primitive: 'heightfield', grid: ground.descriptor };
}

export function placeTerrainLayers(dem, base = [], live = [], { shoreline = false, exaggeration = 1 } = {}) {
  const { datumM, tiles, bytes } = dem;
  const grid = shoreline
    ? { ...dem.grid, heights: dem.grid.heights.map(height => Math.max(0.02, height + datumM * exaggeration)) }
    : dem.grid;
  const ground = (!shoreline && dem.ground) || groundSampler(grid);
  const foundations = new Map();
  let projectionGrid;
  const inputLayers = shoreline ? live : [...base, ...live];
  let sceneWaterElevationMslM = null;
  for (const layer of inputLayers) {
    for (const m of layer.meshes) {
      const level = m.floodDepthSpec?.waterElevationMslM ?? m.absoluteElevationM;
      if (Number.isFinite(level) && (sceneWaterElevationMslM === null || level > sceneWaterElevationMslM)) {
        sceneWaterElevationMslM = level;
      }
    }
  }
  const layers = inputLayers.map(layer => {
    const meshes = layer.meshes.flatMap(rawMesh => {
      const mesh = rawMesh.floodRiskSpec
        ? resolveInfrastructureRisk(rawMesh, { datumM, ground, shoreline, exaggeration, sceneWaterElevationMslM })
        : rawMesh;
      if (!mesh) return [];
      const { center, geometry, name, foundation, terrainAnchor, terrainSolidAnchor, terrainMinElevationM,
        terrainSolidParts, terrainGradeParts, terrainVertexGrade, terrainLedge, terrainTopM, terrainDrawing,
        projectTerrain, terrainEnvelope, absoluteElevationM, geometryElevationM, floodDepthSpec, terrainRoofs } = mesh;
      if (name === groundMeshName) return { ...mesh, geometry: terrainGeometry(ground) };
      if (floodDepthSpec) {
        return buildDepthBandedFloodMeshes(mesh, { datumM, ground, shoreline, exaggeration });
      }
      if (absoluteElevationM !== undefined) {
        const refDatum = shoreline ? 0 : (datumM ?? 0);
        return shift(mesh, (absoluteElevationM - refDatum) * exaggeration - (geometryElevationM ?? 0));
      }
      if (terrainDrawing) return projectRibbon(mesh, terrainDrawing, ground);
      if (terrainAnchor) return shift(mesh, terrainPlazaShift(ground, terrainAnchor));
      if (terrainRoofs) {
        const roof = Math.max(...terrainRoofs.map(({ foundation, top }) => {
          const height = foundations.has(foundation) ? foundations.get(foundation)
            : seatFoundation(ground, foundation).height;
          return height === null ? top : height + (top - foundation.base);
        }));
        if (mesh.terrainRoofOffset !== undefined) {
          return { ...mesh, geometry: { ...geometry, base: roof + mesh.terrainRoofOffset } };
        }
        return shift(mesh, roof - Math.max(...terrainRoofs.map(({ top }) => top)));
      }
      if (terrainSolidAnchor) {
        const sampled = ground.sampleHeight(...terrainSolidAnchor) ?? 0;
        if (terrainMinElevationM !== undefined) {
          const refDatum = shoreline ? 0 : (datumM ?? 0);
          return shift(mesh, Math.max(sampled, (terrainMinElevationM - refDatum) * exaggeration));
        }
        return shift(mesh, sampled);
      }
      if (terrainLedge) {
        const ledge = drapeLedge(terrainLedge, ground);
        return ledge ? { ...mesh, geometry: ledge } : [];
      }
      if (terrainEnvelope) {
        const envelope = drapeEnvelope(terrainEnvelope, ground);
        return envelope?.indices.length ? { ...mesh, geometry: envelope } : [];
      }
      if (terrainGradeParts) {
        const placed = seatGradeParts(geometry, terrainGradeParts, ground);
        return placed.indices.length ? { ...mesh, geometry: placed } : [];
      }
      if (terrainVertexGrade) return { ...mesh, geometry: seatVertices(geometry, ground) };
      if (terrainSolidParts) return seatSolidParts(mesh, terrainSolidParts, ground);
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
        if (terrainTopM !== undefined) {
          const slab = drapeSlab(geometry, terrainTopM, ground);
          return slab ? { ...mesh, geometry: slab } : [];
        }
        const base = ground.footprintBase(geometry.footprint);
        return base === null ? mesh : { ...mesh, geometry: { ...geometry, base } };
      }
      if (terrainTopM === undefined && /^(canopy-tree-|tree-)/.test(name)) {
        const height = ground.sampleHeight(...center);
        return height === null ? [] : shift(mesh, height);
      }
      if (!geometry?.positions) return mesh;
      const offset = terrainTopM ?? mesh.terrainOffset ?? surfaceOffset(name);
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
