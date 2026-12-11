export function buildFastbackTrim(add, { halfW, hood, deck, belt, y0, zR, zF, noseW, tailW }, { box, loftPoints, strut }) {
  const plate = (slot, outline, z, depth) =>
    add(slot, loftPoints([z, z + depth].map(pz => outline.map(([x, y]) => [x, y, pz]))));
  const grilleY = hood - 0.31;
  const grille = [[-0.50, 0.10], [0.50, 0.10], [0.55, 0.03], [0.46, -0.11], [-0.46, -0.11], [-0.55, 0.03]];
  plate('vinyl', grille.map(([x, y]) => [x * 1.05, y * 1.14 + grilleY]), zF - 0.015, 0.033);
  plate('trim', grille.map(([x, y]) => [x, y + grilleY]), zF + 0.015, 0.01);
  for (const [width, y] of [[0.91, grilleY - 0.05], [0.98, grilleY], [1.0, grilleY + 0.05]]) {
    add('vinyl', box(width, 0.012, 0.012, [0, y, zF + 0.027]));
  }

  for (const [z, w, direction] of [[zF, noseW, 1], [zR, tailW, -1]]) {
    plate('trim', [[-w * 0.86, y0 + 0.12], [w * 0.86, y0 + 0.12], [w, y0 + 0.31],
      [w * 0.95, y0 + 0.37], [-w * 0.95, y0 + 0.37], [-w, y0 + 0.31]], z - direction * 0.035, direction * 0.075);
  }
  for (const side of [-1, 1]) {
    const x = side * halfW * 0.985;
    add('trim', box(0.05, 0.11, (zF - zR) * 0.43, [x, y0 + 0.15, 0]));
    const headlamp = [[0.59, -0.035], [0.95, 0.011], [0.94, -0.061], [0.64, -0.084]];
    plate('vinyl', headlamp.map(([u, y]) => [side * noseW * u, hood - 0.14 + y]), zF - 0.014, 0.045);
    add('light', strut([side * noseW * 0.63, hood - 0.185, zF + 0.033],
      [side * noseW * 0.94, hood - 0.146, zF + 0.033], 0.021, 4));
    add('tail', box(0.33, 0.068, 0.07, [side * tailW * 0.76, deck - 0.20, zR]));
    add('tail', strut([side * tailW * 0.90, deck - 0.20, zR - 0.022],
      [side * halfW * 0.98, deck - 0.16, zR + 0.22], 0.025, 4));
    add('signal', box(0.23, 0.027, 0.018, [side * tailW * 0.77, y0 + 0.29, zR - 0.041]));
  }
  add('vinyl', box(tailW * 1.82, 0.064, 0.047, [0, deck - 0.20, zR]));
  add('tail', box(tailW * 1.65, 0.026, 0.02, [0, deck - 0.20, zR - 0.026]));
  add('vinyl', box(0.31, 0.13, 0.027, [0, deck - 0.34, zR - 0.003]));
  add('trim', box(tailW * 1.60, 0.047, 0.15, [0, Math.max(deck, belt) + 0.018, zR + 0.17], [-7, 0, 0]));
}

export function buildRobotaxiMarks(add, { halfW, sillY, belt, zf0, zr0, deck, hood, zR, zF }, { strut }) {
  const mark = (position, point, width) => {
    const path = [[-0.5, 0.24], [-0.25, -0.22], [0, 0.22], [0.25, -0.22], [0.5, 0.24]]
      .map(([x, y]) => point(position, x * width, y * width));
    for (let i = 0; i < 4; i++) add(i < 2 ? 'badge' : 'accent', strut(path[i], path[i + 1], width * 0.071, 5));
  };
  const bodyX = (halfW + halfW * 0.985) / 2 + 0.014;
  for (const side of [-1, 1]) {
    mark([side * bodyX, (belt + sillY) / 2 + 0.04, zr0 + (zf0 - zr0) * 0.61],
      ([x, y, z], a, b) => [x, y + b, z - side * a], 0.42);
  }
  mark([0, deck - 0.34, zR - 0.025], ([x, y, z], a, b) => [x - a, y + b, z], 0.18);
  mark([0, hood - 0.18, zF + 0.012], ([x, y, z], a, b) => [x + a, y + b, z], 0.13);
}
