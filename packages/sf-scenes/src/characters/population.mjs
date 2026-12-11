import { definitionType } from '@fbp/spec';
import { extent } from '../geometry.mjs';
import { shiftMesh } from '../foundation.mjs';
import { geometryBounds, surfaceMesh } from '../meshes.mjs';
import { characterSceneMeshes } from './animation.mjs';
import { CharacterAsset, seededCharacterOptions } from './character-asset.mjs';
import { buildCharacter } from './character.mjs';
import { buildCorgi, picnicBlanket, picnicCups } from './picnic.mjs';
import { seededRandom } from './seed.mjs';

const radius = 0.85;
const picnicRadius = 2.1;
const cellSize = 12;
const defaultAreaPerCharacter = { lawn: 160, path: 75, plaza: 210 };

function surfaceKind(type, { name, material }) {
  if (type === 'gen:character-lineup' && name === 'studio-floor') return 'plaza';
  if (type === 'geo:parks' || /^park-(?:[^-]|-grass-\d+$)/.test(name)) return 'lawn';
  if (type === 'geo:sidewalks' || /sidewalk|(?:^|[-])(?:path|walk)(?:$|-)/.test(name)) return 'path';
  if (type === 'geo:plaza-surfaces') {
    if (/-gravel-\d+$|curb|planting/.test(name)) return;
    return material === 'grass' || /lawn/.test(name) ? 'lawn' : 'plaza';
  }
  if (/^(?:embarcadero-plaza-concrete-apron|harry-bridges-plaza-base)$/.test(name)) return 'plaza';
}

function walkableTriangles(mesh, kind) {
  let { geometry } = mesh;
  if (geometry?.primitive === 'extrude') {
    geometry = surfaceMesh([geometry.footprint], geometry.base + geometry.height);
  }
  if (!geometry?.positions) return [];
  const { positions } = geometry;
  const indices = geometry.indices ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]].map(id => positions.slice(3 * id, 3 * id + 3));
    const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-6) continue;
    triangles.push({ a, b, c, ux, uz, vx, vz, det, kind, area: Math.abs(det) / 2,
      bounds: extent([a, b, c].map(([x, , z]) => [x, z])) });
  }
  return triangles;
}

function surfaceIndex(triangles) {
  const cells = new Map();
  const large = [];
  for (const triangle of triangles) {
    const [l, b, r, t] = triangle.bounds.map(n => Math.floor(n / cellSize));
    if ((r - l + 1) * (t - b + 1) > 128) {
      large.push(triangle);
      continue;
    }
    for (let x = l; x <= r; x++) for (let z = b; z <= t; z++) {
      const key = `${x}/${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(triangle);
    }
  }
  return (x, z) => {
    let top;
    for (const list of [cells.get(`${Math.floor(x / cellSize)}/${Math.floor(z / cellSize)}`) ?? [], large]) {
      for (const { a, b, c, ux, uz, vx, vz, det, kind } of list) {
        const dx = x - a[0], dz = z - a[2];
        const u = (dx * vz - dz * vx) / det, v = (ux * dz - uz * dx) / det;
        if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
        const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
        if (!top || y > top.y) top = { y, kind };
      }
    }
    return top;
  };
}

function obstacle(type, mesh) {
  const { name, geometry, foundation, boundsMeters } = mesh;
  const footprint = geometry?.footprint ?? geometry?.inputs?.base?.footprint;
  const ring = type === 'gen:character-lineup' ? footprint : foundation?.rings?.[0] ?? footprint;
  if (ring?.length && !(mesh.terrainTopM !== undefined && !foundation)) return { ring, bounds: extent(ring) };
  if (!/^(?:gen:character|geo:buildings|gen:buildings|landmark:)/.test(type)
    && !/^(?:lady-\d+--(?:paint|hedge|stairs)|tree-|park--trunk)/.test(name)) return;
  if (name === 'park--trunk') {
    const { positions } = geometry;
    return Array.from({ length: positions.length / 3 }, (_, i) =>
      ({ bounds: [positions[3 * i], positions[3 * i + 2], positions[3 * i], positions[3 * i + 2]] }));
  }
  const bounds = boundsMeters ?? (geometry?.positions ? geometryBounds(geometry) : undefined);
  if (!bounds) return;
  return { bounds: [bounds.min[0], bounds.min[2], bounds.max[0], bounds.max[2]] };
}

function intersects({ bounds: [l, b, r, t], ring }, [x, z], clearance) {
  if (x < l - clearance || x > r + clearance || z < b - clearance || z > t + clearance) return false;
  if (!ring) return true;
  let inside = false;
  for (const [i, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(i + 1) % ring.length];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
    const dx = bx - ax, dz = bz - az;
    const projection = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
    const u = Math.min(1, Math.max(0, projection));
    if (Math.hypot(x - ax - u * dx, z - az - u * dz) < clearance) return true;
  }
  return inside;
}

function contactHeight(meshes, support) {
  let highest = -Infinity, lowest = Infinity;
  const minY = Math.min(...meshes.map(mesh => mesh.boundsMeters.min[1]));
  for (const { geometry: { positions } } of meshes) {
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] > minY + 0.035) continue;
      const y = support(positions[i], positions[i + 2]);
      if (y === undefined) return;
      const base = y - positions[i + 1];
      highest = Math.max(highest, base);
      lowest = Math.min(lowest, base);
    }
  }
  if (highest - lowest <= 0.16) return highest + 0.005;
}

export function populateCharacters(layers, {
  seed, sampleHeight, maxCharacters = 30, areaPerCharacter = {}, bounds,
  picnicChance = 0.35, dogChance = 0.3, picnicDogs = false,
} = {}) {
  const random = seededRandom(seed);
  const triangles = [], blockers = [];
  for (const { definition, meshes } of layers) {
    const type = definition ? definitionType(definition) : '';
    for (const mesh of meshes) {
      const kind = surfaceKind(type, mesh);
      if (kind) triangles.push(...walkableTriangles(mesh, kind));
      else blockers.push(...[obstacle(type, mesh)].flat().filter(Boolean));
    }
  }
  const sample = surfaceIndex(triangles);
  const support = (x, z) => {
    const top = sample(x, z)?.y;
    if (top !== undefined) return Math.max(top, sampleHeight?.(x, z) ?? -Infinity);
  };
  const groups = new Map();
  const inBounds = ([x, z]) => !bounds || (x >= bounds[0] && z >= bounds[1] && x <= bounds[2] && z <= bounds[3]);
  for (const triangle of triangles) {
    const [l, b, r, t] = triangle.bounds;
    const area = bounds ? triangle.area * (
      Math.max(0, Math.min(r, bounds[2]) - Math.max(l, bounds[0])) / (r - l)
      * Math.max(0, Math.min(t, bounds[3]) - Math.max(b, bounds[1])) / (t - b)
    ) : triangle.area;
    if (!area) continue;
    if (!groups.has(triangle.kind)) groups.set(triangle.kind, { triangles: [], area: 0 });
    const group = groups.get(triangle.kind);
    group.area += area;
    group.triangles.push({ triangle, end: group.area });
  }
  const spawns = [], meshes = [], occupied = [];
  const available = (point, clearance) => inBounds(point) && sample(...point)
    && !blockers.some(blocker => intersects(blocker, point, clearance))
    && !occupied.some(({ point: [x, z], radius }) => Math.hypot(point[0] - x, point[1] - z) < clearance + radius);
  function prepare(point, pose, yaw, kind, topOffset = 0, offset = 0) {
    if (spawns.length + offset >= maxCharacters || !available(point, radius)) return;
    const id = `ped-${spawns.length + offset + 1}`;
    const [x, z] = point;
    const characterSeed = pose === 'dog' ? undefined : random();
    const spec = { id, position: point, yawDeg: yaw, pose };
    const body = pose === 'dog' ? buildCorgi({ id, position: [x, 0, z], yawDeg: yaw })
      : buildCharacter(seededCharacterOptions(characterSeed, spec)).meshes;
    const baseY = contactHeight(body, support);
    if (baseY !== undefined) return {
      body, characterSeed, spawn: { id, point, baseY: baseY + topOffset, pose, kind },
    };
  }
  function commit({ body, characterSeed, spawn }) {
    const { id, point, baseY, pose, kind } = spawn;
    const route = kind === 'path' && pathFrom(point);
    if (route) {
      const asset = new CharacterAsset({
        id, seed: characterSeed, pose, baseY,
        behavior: { type: 'walk-path', path: route, speed: pose === 'jog-stride' ? 2.5 : 1.25 },
      });
      meshes.push(...characterSceneMeshes(asset, 0, support));
    } else {
      meshes.push(...body.map(mesh => shiftMesh(mesh, baseY)));
    }
    spawns.push(spawn);
    occupied.push({ point: spawn.point, radius });
  }
  function pathFrom(point) {
    const [x, z] = point;
    const phase = seededRandom(`route:${seed}:${spawns.length}`)() * Math.PI * 2;
    for (const length of [2.5, 1.25]) {
      for (let i = 0; i < 8; i++) {
        const angle = phase + i * Math.PI / 4;
        const dx = Math.sin(angle) * length, dz = Math.cos(angle) * length;
        if ([0.25, 0.5, 0.75, 1].every(t => {
          const p = [x + dx * t, z + dz * t];
          return sample(...p)?.kind === 'path' && available(p, radius);
        })) return [point, [x + dx, z + dz]];
      }
    }
  }
  function add(point, pose, yaw, kind) {
    const candidate = prepare(point, pose, yaw, kind);
    if (!candidate) return false;
    commit(candidate);
    return true;
  }
  function addPicnic(point, yaw, remaining) {
    if (!available(point, picnicRadius)) return false;
    const [x, z] = point;
    const seats = [[x - 0.9, z], [x + 0.9, z]];
    const onLawn = point => inBounds(point) && sample(...point)?.kind === 'lawn';
    if (!seats.every(onLawn)) return false;
    const first = prepare(seats[0], 'picnic-seat', 65, 'lawn', 0.028);
    const second = prepare(seats[1], 'picnic-seat', -65, 'lawn', 0.028, 1);
    if (!first || !second) return false;
    let dog;
    if (picnicDogs && remaining > 2) {
      const dogPoint = [x + 2.5, z + 2];
      if (!onLawn(dogPoint)) return false;
      dog = prepare(dogPoint, 'dog', yaw, 'lawn', 0, 2);
      if (!dog) return false;
    }
    const suffix = spawns.length + seats.length;
    let supported = true;
    const height = (x, z) => {
      if (onLawn([x, z])) return support(x, z);
      supported = false;
      return support(...point);
    };
    const props = [...picnicBlanket({ id: `mat-${suffix}`, x, z, height }),
      ...picnicCups({ id: `cups-${suffix}`, positions: [[x - 0.35, z + 0.58], [x + 0.4, z + 0.54]], height })];
    if (!supported) return false;
    commit(first);
    commit(second);
    meshes.push(...props);
    occupied.push({ point, radius: picnicRadius });
    if (dog) commit(dog);
    return true;
  }
  for (const [kind, group] of groups) {
    const quota = Math.min(Math.ceil(maxCharacters / groups.size),
      Math.ceil(group.area / (areaPerCharacter[kind] ?? defaultAreaPerCharacter[kind])));
    const start = spawns.length;
    for (let attempt = 0; attempt < quota * 40 && spawns.length - start < quota && spawns.length < maxCharacters; attempt++) {
      const pick = random() * group.area;
      let lo = 0, hi = group.triangles.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (pick < group.triangles[mid].end) hi = mid;
        else lo = mid + 1;
      }
      const { a, b, c } = group.triangles[lo].triangle;
      const u = Math.sqrt(random()), v = random();
      const point = [0, 2].map(i => a[i] * (1 - u) + b[i] * u * (1 - v) + c[i] * u * v);
      if (!inBounds(point) || sample(...point)?.kind !== kind) continue;
      const [x, z] = point, yaw = random() * 360;
      const remaining = Math.min(quota - (spawns.length - start), maxCharacters - spawns.length);
      if (kind === 'lawn' && remaining >= 2 && random() < picnicChance && addPicnic(point, yaw, remaining)) continue;
      if (kind === 'plaza') {
        if (add(point, 'idle', yaw, kind) && spawns.length - start < quota) {
          const radians = yaw * Math.PI / 180;
          const companion = [x + Math.sin(radians) * 1.9, z + Math.cos(radians) * 1.9];
          if (sample(...companion)?.kind === kind) add(companion, 'look-up', yaw + 180, kind);
        }
      } else {
        add(point, kind === 'path' ? (random() < 0.35 ? 'jog-stride' : 'walk')
          : (random() < dogChance ? 'dog' : 'picnic-seat'), yaw, kind);
      }
    }
  }
  return { meshes, spawns };
}
