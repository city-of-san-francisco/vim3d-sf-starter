import { CylinderGeometry, Quaternion, Vector3 } from 'three';
import { circle, mergedGeometry } from './landmark-shapes.mjs';
import { groundTopM } from './surface.mjs';

const up = new Vector3(0, 1, 0);
const directions = circle(1, 3);
const heightLevels = [0, 26, 52, 78, 103, 127, 151, 172, 191, 209, 225, 241];
const spans = [29, 26, 22, 18, 14, 12, 12, 13, 15, 17, 20, 23];
const red = '#ae322d', white = '#ebe9dc';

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
  const rings = heightLevels.map((y, i) => directions.map(([x, z]) => [x * spans[i], groundTopM + y, z * spans[i]]));
  const foundation = { rings: [rings[0].map(([x, , z]) => [x, z])], base: groundTopM };
  const part = (name, color, beams) => ({ name: `sutro-tower--${name}`, color, geometry: mergedGeometry(beams), foundation });
  const levels = distant ? [rings[0], rings[5], rings[8], rings.at(-1)] : rings;
  const meshes = levels.slice(1).map((high, level) => {
    const low = levels[level];
    const members = low.flatMap((foot, leg) => {
      const next = (leg + 1) % low.length;
      if (distant) return [beam(foot, high[leg], 1.6), beam(high[leg], high[next], 0.9)];
      return [beam(foot, high[leg], 0.8), beam(high[leg], high[next], 0.42),
        beam(foot, high[next], 0.28), beam(low[next], high[leg], 0.28)];
    });
    return part(`truss-${level + 1}`, Math.floor(level / 2) % 2 ? white : red, members);
  });
  const top = rings.at(-1);
  return [...meshes, ...top.flatMap(([x, y, z], i) => [
    part(`mast-${i + 1}`, red, [beam([x, y, z], [x, groundTopM + 268, z], 1.5, 1)]),
    part(`antenna-${i + 1}`, white, [beam([x, groundTopM + 268, z], [x, groundTopM + 297.8, z], 1, 0.28)]),
  ])];
}
