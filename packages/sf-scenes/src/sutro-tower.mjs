import { CylinderGeometry, Quaternion, Vector3 } from 'three';
import district from '../districts/sutro-tower.json' with { type: 'json' };
import { circle, mergedGeometry } from './landmark-shapes.mjs';
import { groundTopM } from './surface.mjs';

export const sutroTowerAnchor = district.origin;

const up = new Vector3(0, 1, 0);
const directions = circle(1, 3);
// Height and leg radius at each paint break; the crown flares out above the waist.
const profile = [[0, 30], [34, 26], [69, 22], [104, 17], [138, 13], [172, 10], [204, 13], [233, 17]];
const red = '#bd3a30', white = '#ede8db';
const antennaTips = [294, 289, 297.8];
const points = (y, span) => directions.map(([x, z]) => [x * span, groundTopM + y, z * span]);
const atHeight = ([x, , z], y) => [x, groundTopM + y, z];

function beam(start, end, radius, tipRadius = radius) {
  const a = new Vector3(...start), b = new Vector3(...end);
  const direction = b.clone().sub(a);
  const geometry = new CylinderGeometry(tipRadius, radius, direction.length(), 4);
  const rotation = new Quaternion().setFromUnitVectors(up, direction.normalize());
  geometry.applyQuaternion(rotation).translate(...a.add(b).multiplyScalar(0.5).toArray());
  const mesh = { positions: Array.from(geometry.attributes.position.array), indices: Array.from(geometry.index.array) };
  geometry.dispose();
  return mesh;
}

export function sutroTowerMeshes({ distant = false } = {}) {
  const rings = profile.map(([y, span]) => points(y, span));
  const foundation = { rings: [rings[0].map(([x, , z]) => [x, z])], base: groundTopM };
  const part = (name, color, beams, emission) => ({
    name: `sutro-tower--${name}`, color, geometry: mergedGeometry(beams), foundation, ...(emission && { emission }),
  });
  const meshes = rings.slice(1).map((high, level) => {
    const low = rings[level];
    const radius = i => 2.45 - i * 0.16;
    const members = low.flatMap((foot, leg) => {
      const next = (leg + 1) % 3;
      const beams = [beam(foot, high[leg], radius(level), radius(level + 1))];
      if (level % 2 === 0 || level === 5) beams.push(beam(high[leg], high[next], level >= 5 ? 1.65 : 1.15));
      if (!distant) beams.push(beam(foot, high[next], level >= 5 ? 0.48 : 0.24),
        beam(low[next], high[leg], level >= 5 ? 0.48 : 0.24));
      return beams;
    });
    return part(`truss-${level + 1}`, level % 2 ? white : red, members);
  });
  meshes.push(part('footings', '#82827b', rings[0].map(foot => beam(atHeight(foot, -9), atHeight(foot, 1.2), 4.2, 3.5))));

  const top = rings.at(-1);
  const platforms = [5, 6, 7].flatMap(level => rings[level].flatMap((a, i) => {
    const b = rings[level][(i + 1) % 3];
    const [y] = profile[level];
    const members = [beam(atHeight(a, y - 2.7), atHeight(b, y - 2.7), 0.6)];
    if (!distant) for (let j = 0; j < 6; j++) {
      const along = (t, dy) => a.map((n, axis) => n + (b[axis] - n) * t + (axis === 1 ? dy : 0));
      members.push(beam(along(j / 6, -2.7), along((j + 1) / 6, 0), 0.21));
    }
    return members;
  }));
  const crown = points(233, 36);
  meshes.push(part('decks', '#b3a69c', platforms));
  meshes.push(part('crossarms', red, top.flatMap((a, i) => [
    beam(a, crown[i], 1.1, 0.6),
    beam(atHeight(a, 225), crown[i], 0.7, 0.35),
  ])));

  const highLights = [], deckLights = [];
  for (const [i, leg] of top.entries()) {
    const tip = antennaTips[i];
    const at = y => atHeight(leg, y);
    meshes.push(part(`mast-${i + 1}`, red, [beam(at(233), at(264), 1.55, 1.24)]));
    meshes.push(part(`antenna-${i + 1}`, white, [
      beam(at(264), at(tip - 7), 1.24, 0.89),
      beam(at(tip - 7), at(tip), 0.46, 0.28),
    ]));
    if (!distant) {
      const [x, y, z] = crown[i], [dx, dz] = directions[i];
      const stub = [x - dx * 4, y, z - dz * 4];
      meshes.push(part(`stub-${i + 1}`, white, [beam(stub, atHeight(stub, 247 + 3 * i), 0.53, 0.23)]));
    }
    highLights.push(beam(at(tip - 2), at(tip), 0.82));
    deckLights.push(beam(crown[i], atHeight(crown[i], 234.7), 0.82));
  }
  return [...meshes,
    part('beacons', '#ff2119', highLights, { strength: 0.5, phase: 0, speedHz: 0.7 }),
    part('markers', '#500d07', deckLights, { color: '#ff2119', strength: 2 }),
  ];
}
