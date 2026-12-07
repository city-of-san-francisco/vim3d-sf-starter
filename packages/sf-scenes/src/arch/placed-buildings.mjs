import { Euler, Matrix4, Vector3 } from 'three';
import { geometryObject } from './building-base.mjs';

const epsilon = 1e-12, degrees = 180 / Math.PI;

export function copiedBuildingMeshes(geometry, name, color) {
  let tilted = 0, unsupported = 0;
  const meshes = geometry.geometries.flatMap(({ geometry, translate, scale, rotate = [0, 0, 0], lot, attributes }, i) => {
    const matrix = new Matrix4().makeRotationFromEuler(new Euler(...rotate.map(angle => angle / degrees)));
    const [, , , , upX, upY, upZ] = matrix.elements;
    if (upY <= 0 || Math.hypot(upX, upZ) > epsilon) {
      tilted++;
      return [];
    }
    const shells = geometry.kind === 'merge' ? geometry.geometries : [geometry];
    if (shells.some(shell => !['extrude', 'mesh'].includes(shell.primitive))) {
      unsupported++;
      return [];
    }
    matrix.scale(new Vector3(...scale)).setPosition(...translate);
    const apply = (x, y, z) => new Vector3(x, y, z).applyMatrix4(matrix).toArray();
    return shells.map((shell, j) => {
      const placed = shell.primitive === 'extrude'
        ? { ...shell, base: translate[1] + shell.base * scale[1], height: shell.height * scale[1],
          footprint: shell.footprint.map(([x, z]) => { const [tx, , tz] = apply(x, 0, z); return [tx, tz]; }) }
        : { ...shell, positions: Array.from({ length: shell.positions.length / 3 }, (_, k) =>
          apply(...shell.positions.slice(3 * k, 3 * k + 3))).flat() };
      return { ...geometryObject(`${name}-${i + 1}-${j + 1}`, placed, color),
        lot: { id: lot, position: [translate[0], translate[2]], attributes } };
    });
  });
  if (tilted || unsupported) {
    console.warn(`Building copy layer ${name}: skipped ${tilted + unsupported} copies (${tilted} not upright, ${unsupported} unsupported geometry)`);
  }
  return meshes;
}
