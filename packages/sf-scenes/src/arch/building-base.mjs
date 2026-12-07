import { plinthMesh, seatFoundation, shiftMesh } from '../foundation.mjs';
import { geometryBounds } from '../meshes.mjs';
import { groundTopM } from '../surface.mjs';
import { heightSampler } from './heightfield.mjs';

export function geometryObject(name, geometry, color, feature) {
  const boundsMeters = geometryBounds(geometry.vertices ? { positions: geometry.vertices.flat() } : geometry);
  const [x, centerY, z] = boundsMeters.min.map((n, i) => (n + boundsMeters.max[i]) / 2);
  return { name, geometry, color, feature, boundsMeters, center: [x, z], centerY };
}

export function placeBuildings({ footprints, heightfield }) {
  if (!heightfield) return { meshes: footprints.meshes, sources: footprints.sources };
  const sampler = heightSampler(heightfield);
  const courtyardBases = new Map();
  for (const { name, geometry } of footprints.meshes) {
    if (geometry?.primitive !== 'mesh' || !name.endsWith('--roof-1') || !geometry.indices) continue;
    let base = Infinity;
    for (let i = 0; i < geometry.indices.length; i += 3) {
      const triangle = geometry.indices.slice(i, i + 3).map(index => [
        geometry.positions[index * 3], geometry.positions[index * 3 + 2],
      ]);
      base = Math.min(base, sampler.footprintBase(triangle) ?? Infinity);
    }
    if (Number.isFinite(base)) courtyardBases.set(name.slice(0, -'roof-1'.length), base);
  }
  const foundations = new Map();
  const seatPart = mesh => {
    const { name, geometry, color, feature, foundation } = mesh;
    const dy = foundations.get(foundation) - foundation.base;
    if (dy === 0) return mesh;
    const shifted = shiftMesh(mesh, dy);
    if (shifted.geometry !== geometry) return { ...shifted, ...geometryObject(name, shifted.geometry, color, feature) };
    // Node-graph geometry moves by a transform offset, so its bounds move with it.
    const move = ([x, y, z]) => [x, y + dy, z];
    return { ...shifted, centerY: mesh.centerY + dy,
      boundsMeters: { min: move(mesh.boundsMeters.min), max: move(mesh.boundsMeters.max) } };
  };
  const meshes = footprints.meshes.flatMap(mesh => {
    const { name, geometry, color, feature, foundation } = mesh;
    if (foundation) {
      if (foundations.has(foundation)) return seatPart(mesh);
      const seat = seatFoundation(sampler, foundation);
      foundations.set(foundation, seat.height ?? groundTopM);
      const plinth = plinthMesh(foundation, seat);
      return plinth ? [seatPart(mesh), { ...plinth, feature }] : seatPart(mesh);
    }
    let placed;
    if (geometry?.primitive === 'extrude' || geometry?.primitive === 'stack') {
      const base = sampler.footprintBase(geometry.footprint) ?? groundTopM;
      if (base === geometry.base) return mesh;
      placed = { ...geometry, base };
    } else {
      const base = courtyardBases.get(name.replace(/(?:facade|roof-1)$/, ''));
      if (base === undefined || geometry?.primitive !== 'mesh' || base === groundTopM) return mesh;
      placed = { ...geometry, positions: geometry.positions.map((n, i) => i % 3 === 1 ? n + base - groundTopM : n) };
    }
    return { ...mesh, ...geometryObject(name, placed, color, feature) };
  });
  return { meshes, sources: footprints.sources };
}
