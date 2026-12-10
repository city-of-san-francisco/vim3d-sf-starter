import { chamferedRectRing } from '../characters/mesh.mjs';

export const CONVERTIBLE_COLORS = {
  driverSkin: '#b17b53', passengerSkin: '#cf956a', hair: '#392b24', cap: '#aa502d',
  driverShirt: '#d59252', passengerShirt: '#287b7c', print: '#e4d7aa',
  board: '#f0deb1', stringer: '#a44c3f',
};

export function convertibleCabin(add, { halfW, y0, belt, top, zr0, zf0, zf1, bx, tx, spec },
  { box, loftPoints, quadSlab, strut }) {
  const center = (zr0 + zf0) / 2;
  const depth = zf0 - zr0;
  const floor = y0 + (belt - y0) * 0.39;
  add('trim', box(halfW * 1.86, floor - y0, depth, [0, (floor + y0) / 2, center]));
  for (const s of [-1, 1]) {
    const wall = [[s * halfW * 0.9, y0], [s * halfW, floor], [s * halfW * 0.985, belt - 0.05],
      [s * (halfW * 0.985 - 0.05), belt], [s * halfW * 0.83, belt], [s * halfW * 0.83, y0]];
    add('paint', loftPoints([zr0, zf0].map(z => wall.map(([x, y]) => [x, y, z]))));
    add('interior', box(0.045, 0.14, depth * 0.89, [s * halfW * 0.813, belt - 0.09, center]));
  }

  const glass = [[-bx, belt, zf0], [bx, belt, zf0], [tx, top, zf1], [-tx, top, zf1]];
  add('glass', quadSlab(glass, [0, 0.3, 1], { thickness: 0.004 }));
  for (let i = 0; i < glass.length; i++) add('chrome', strut(glass[i], glass[(i + 1) % glass.length], 0.023, 4));
  add('trim', box(bx * 1.83, 0.12, 0.17, [0, belt - 0.05, zf0 - 0.09]));
  const seatZ = zr0 + depth * 0.45;
  const seatY = floor + 0.14;
  const seatX = halfW * 0.45;
  const wheelY = belt + 0.035;
  const wheelZ = zf0 - 0.29;
  const wheel = Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5;
    return [seatX + 0.145 * Math.cos(a), wheelY + 0.137 * Math.sin(a), wheelZ - 0.047 * Math.sin(a)];
  });
  for (let i = 0; i < wheel.length; i++) add('trim', strut(wheel[i], wheel[(i + 1) % wheel.length], 0.015, 4));
  for (const i of [0, 3, 6]) add('trim', strut([seatX, wheelY, wheelZ], wheel[i], 0.013, 4));

  for (const s of [-1, 1]) {
    const x = s * seatX;
    add('interior', box(halfW * 0.63, 0.17, 0.56, [x, seatY - 0.06, seatZ]));
    add('interior', box(halfW * 0.65, belt - seatY + 0.2, 0.14, [x, (belt + seatY) / 2 + 0.06, seatZ - 0.27], [-12, 0, 0]));
    if (!spec.occupants) continue;
    const driver = s > 0;
    const shirt = driver ? 'driverShirt' : 'passengerShirt';
    const skin = driver ? 'driverSkin' : 'passengerSkin';
    const z = seatZ + 0.045;
    const ring = (y, zc, w, d) => chamferedRectRing(w, d, 0.32).map(([dx, dz]) => [x + dx, y, zc + dz]);
    add(shirt, loftPoints([
      ring(seatY, z + 0.09, 0.15, 0.095), ring(belt + 0.23, z, 0.222, 0.113), ring(belt + 0.29, z, 0.144, 0.085),
    ]));
    add(skin, strut([x, belt + 0.26, z + 0.01], [x, belt + 0.38, z + 0.03], 0.065, 6));
    add(skin, loftPoints([
      ring(belt + 0.33, z + 0.055, 0.066, 0.078), ring(belt + 0.43, z + 0.036, 0.105, 0.105),
      ring(belt + 0.53, z + 0.024, 0.09, 0.093),
    ]));
    add(driver ? 'cap' : 'hair', loftPoints([
      ring(belt + 0.465, z + 0.017, 0.11, 0.114), ring(belt + 0.55, z + 0.022, 0.104, 0.106),
      ring(belt + 0.585, z + 0.021, 0.058, 0.063),
    ]));
    if (driver) {
      add('cap', box(0.174, 0.022, 0.11, [x, belt + 0.474, z + 0.144]));
      add('hair', strut([x, belt + 0.48, z - 0.062], [x + 0.095, belt + 0.135, z - 0.17], 0.066, 5));
    } else {
      for (const [dx, dy] of [[-0.14, 0.15], [0.08, 0.2], [0.15, 0.1], [-0.03, 0.08]]) {
        for (const angle of [0, 60, 120]) {
          add('print', box(0.045, 0.012, 0.009, [x + dx, belt + dy, z - 0.106], [0, 0, angle]));
        }
      }
    }
    for (const arm of [-1, 1]) {
      const shoulder = [x + arm * 0.17, belt + 0.225, z];
      const elbow = [x + arm * 0.21, belt + 0.035, z + 0.23];
      const hand = driver ? wheel[arm > 0 ? 0 : 5] : [x + arm * 0.255, belt + 0.015, z + 0.39];
      add(shirt, strut(shoulder, shoulder.map((n, i) => n * 0.55 + elbow[i] * 0.45), 0.078, 5));
      add(skin, strut(shoulder.map((n, i) => n * 0.65 + elbow[i] * 0.35), elbow, 0.058, 5));
      add(skin, strut(elbow, hand, 0.047, 5));
    }
  }
  if (spec.surfboard) {
    const tipZ = seatZ + 0.31;
    const rings = [[0.115, 0.035], [0.226, 0.045], [0.242, 0.044], [0.128, 0.029], [0.014, 0.01]]
      .map(([width, thickness], i) => {
        const t = i / 4;
        const y = floor + t * (belt + 0.57 - floor);
        const z = tipZ - (1 - t) * 0.78;
        return chamferedRectRing(width, thickness / 2, 0.35).map(([x, dz]) => [x - t * 0.12, y, z + dz]);
      });
    add('board', loftPoints(rings));
    for (let i = 0; i < rings.length - 1; i++) {
      const rear = ring => [(ring[0][0] + ring[1][0]) / 2, ring[0][1], Math.min(...ring.map(p => p[2])) - 0.003];
      const a = rear(rings[i]);
      const b = rear(rings[i + 1]);
      add('stringer', strut(a, b, 0.008, 4));
    }
  }
}
