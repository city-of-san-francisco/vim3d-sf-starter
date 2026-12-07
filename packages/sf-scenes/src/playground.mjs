import { block, layoutFrame, plazaMesh, rect, rod } from './plaza.mjs';
import { circle, ellipsoid, mergedGeometry, translateRing } from './landmark-shapes.mjs';
import { surfaceMesh } from './meshes.mjs';

const tau = Math.PI * 2;
const segments = 36;

export function buildPlayground(origin, { frame, id, bounds, gate, structures, groves = [], topM = 1.4 }) {
  const project = layoutFrame(origin, frame);
  const [left, south, right, north] = bounds;
  const finish = {
    rubber: '#758660', track: '#728f9e', steel: '#bac2bf', net: '#417185',
    deck: '#aaa999', fence: '#626763', pads: '#c7b996', planting: '#536943',
  };
  const layers = Object.fromEntries(Object.keys(finish).map(key => [key, []]));
  const put = (part, geometry, placement) => layers[part].push({ geometry, ...placement });
  const at = ([u, v], height) => {
    const [x, z] = project([u, v]);
    return [x, topM + height, z];
  };
  const line = (part, a, b, radius, sides) => put(part, rod(a, b, radius, sides),
    part === 'fence' && a[1] === b[1] ? { rail: { a, b, radius } } : {});
  const ring = (u, v, radius) => translateRing(circle(radius, segments), u, v);
  const fill = (part, outline, height, holes = []) =>
    put(part, surfaceMesh([outline, ...holes].map(r => r.map(project)), topM + height), { topM: topM + height });
  const rail = (part, point, radius, closed = true) => {
    const path = Array.from({ length: segments + 1 }, (_, i) => point(i * tau / segments));
    if (closed) path[segments] = path[0];
    for (let i = 1; i < path.length; i++) line(part, path[i - 1], path[i], radius, 6);
  };
  const onRing = (u, v, radius, angle, y) => at([u + radius * Math.cos(angle), v + radius * Math.sin(angle)], y);
  const fences = [
    [[left, south], [right, south]], [[right, south], [right, north]],
    [[right, north], [left, north]], [[left, north], [left, south]],
  ];
  for (const [i, [a, b]] of fences.entries()) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const point = (d, y) => at(a.map((value, j) => value + (b[j] - value) * d / length), y);
    const spans = i === gate.side ? [[0, gate.offset], [gate.offset + gate.width, length]] : [[0, length]];
    for (const [start, end] of spans) {
      line('fence', point(start, 0.96), point(end, 0.96), 0.031);
      line('fence', point(start, 0.14), point(end, 0.14), 0.023);
      const count = Math.ceil((end - start) / 0.21);
      for (let k = 0; k <= count; k++) {
        const d = start + (end - start) * k / count;
        line('fence', point(d, 0), point(d, 0.98), k % 9 === 0 || k === count ? 0.029 : 0.012);
      }
    }
  }
  fill('rubber', rect(bounds), 0);
  for (const { type, center: [u, v], radius: r, height: h, phase = 0 } of structures) {
    if (type === 'cloud') {
      fill('track', ring(u, v, r + 0.9), 0.012, [ring(u, v, r - 0.46)]);
      const rings = [[0.68, 0.29], [1.00, 0.59], [0.84, 0.88]];
      for (let j = 0; j < rings.length; j++) {
        const [width, level] = rings[j];
        const edge = (angle, factor = 1) => onRing(u, v, width * r * factor, angle, h * level + Math.sin(angle + j) * 0.28);
        rail('steel', edge, 0.09);
        rail('net', angle => edge(angle, 0.45), 0.021);
        rail('net', angle => edge(angle, 0.69), 0.021);
        for (let i = 0; i < segments; i++) {
          const t = i * tau / segments;
          const inner = onRing(u, v, r * 0.17, t + 0.28, h * level - 0.36);
          line('net', edge(t), inner, 0.016, 5);
          if (j > 0 && i % 4 === 0) {
            const [lastWidth, lastLevel] = rings[j - 1];
            line('net', edge(t), onRing(u, v, lastWidth * r, t + 0.32, h * lastLevel), 0.022, 5);
          }
          if (j === 1 && i % 6 === 0) {
            line('steel', onRing(u, v, 0.78 * r, t + 0.12, 0), edge(t), 0.098);
          }
        }
      }
      const cos = Math.cos(phase), sin = Math.sin(phase);
      const points = [[0.92, h * 0.57], [1.17, h * 0.23], [1.46, 0.13]].flatMap(([distance, y]) =>
        [-0.43, 0.43].map(d => at([u + r * distance * cos - d * sin, v + r * distance * sin + d * cos], y)));
      put('deck', { primitive: 'mesh', positions: points.flat(), indices: [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5] });
      for (const j of [0, 1]) {
        line('steel', points[j], points[2 + j], 0.046);
        line('steel', points[2 + j], points[4 + j], 0.046);
      }
    } else if (type === 'helix') {
      fill('track', ring(u, v, r + 0.8), 0.012, [ring(u, v, r - 0.5)]);
      const edge = (angle, outer = true) => onRing(u, v, r * (outer ? 1 : 0.47), angle + phase,
        0.13 + h * angle / tau - (outer ? 0 : 0.18));
      rail('steel', edge, 0.075, false);
      rail('steel', angle => edge(angle, false), 0.055, false);
      for (let i = 1; i <= segments; i++) {
        const t = i * tau / segments;
        line('net', edge(t), edge(t, false), 0.024, 5);
        line('net', edge(t), edge(t - tau / segments, false), 0.016, 5);
        if (i % 6 === 0) line('steel', onRing(u, v, r * 0.82, t + phase, 0), edge(t), 0.064);
      }
    } else if (type === 'pods') {
      fill('track', ring(u, v, r), 0.018);
      for (let i = 0; i < 7; i++) {
        const t = i * 2.39996, d = r * Math.sqrt(i / 7) * 0.84;
        const y = 0.21 + i % 3 * h * 0.21;
        put('pads', ellipsoid(at([u + d * Math.cos(t), v + d * Math.sin(t)], y), [0.62, y + 0.025, 0.55]));
      }
    } else if (type === 'swings') {
      const a = u - r, b = u + r;
      line('steel', at([a, v], h), at([b, v], h), 0.072);
      for (const x of [a, b]) for (const s of [-1, 1]) {
        line('steel', at([x, v + s * 0.83], 0), at([x, v], h), 0.065);
      }
      for (const x of [u - r / 2, u + r / 2]) {
        for (const side of [-1, 1]) line('net', at([x + side * 0.23, v], h), at([x + side * 0.23, v], 0.55), 0.019);
        put('deck', block(at([x, v], 0.55), [0.58, 0.07, 0.28]));
      }
    } else {
      throw new Error(`Unknown playground structure: ${type}`);
    }
  }
  for (const [u, v, radius] of groves) {
    fill('pads', ring(u, v, radius + 0.12), 0.024);
    put('planting', ellipsoid(at([u, v], 0.28), [radius, 0.41, radius * 0.86]));
  }
  return Object.entries(layers).filter(([, parts]) => parts.length)
    .map(([part, parts]) => {
      const terrainGradeParts = parts.map(({ geometry, ...placement }) => ({
        vertexCount: geometry.positions.length / 3, indexCount: geometry.indices.length, ...placement,
      }));
      return plazaMesh(`${id}-${part}`, mergedGeometry(parts.map(({ geometry }) => geometry)), finish[part], { terrainGradeParts });
    });
}
