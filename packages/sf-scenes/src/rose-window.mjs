import { circle, facadeSolid, mergedGeometry, translateRing } from './landmark-shapes.mjs';

const tau = 2 * Math.PI;
const polar = (r, angle) => [r * Math.sin(angle), r * Math.cos(angle)];
const glass = ['#257bea', '#18bfca', '#253caa', '#c62167', '#d78037', '#7a37c9', '#2061d3', '#26ac90'];

function roseWindowPanels(radius) {
  return [
    ...Array.from({ length: 24 }, (_, i) => {
      const outer = i < 12;
      const angle = (i % 12 + (outer ? 0.5 : 0)) * tau / 12;
      const [u, v] = polar(radius * 0.77 * (outer ? 1 : 0.62), angle);
      return { panel: i + 1, angle, u, v, size: radius * (outer ? 0.166 : 0.102) };
    }),
    { panel: 25, angle: 0, u: 0, v: 0, size: radius * 0.175 },
  ];
}

export function roseWindow(frame, { centerY, radius, depth }) {
  const mesh = (name, color, geometry, material) => ({ name, color, geometry, ...material });
  const stone = { roughness: 0.79, ior: 1.51 };
  const pane = { roughness: 0.095, transmission: 0.86, ior: 1.52 };
  const at = (r, y = centerY) => translateRing(circle(r, 64), 0, y);
  const glassDepth = depth + 0.08;
  const panels = roseWindowPanels(radius);
  const meshes = [
    mesh('rose-window-recess', '#191b29', facadeSolid(frame, at(radius), depth), stone),
    mesh('rose-window-outer-moulding', '#dcd2ac',
      facadeSolid(frame, at(radius * 1.075), depth + 0.26, depth - 0.08, [at(radius * 0.958)]), stone),
    mesh('rose-window-inner-moulding', '#a69a84',
      facadeSolid(frame, at(radius * 0.60), depth + 0.16, depth + 0.05, [at(radius * 0.58)]), stone),
  ];
  const leading = [];
  for (const { panel, u, v, size, angle } of panels) {
    const y = centerY + v;
    const petal = r => Array.from({ length: 32 }, (_, i) => {
      const a = i * tau / 32;
      const [x, h] = polar(r * (0.86 + 0.14 * Math.cos(4 * a)), a + angle);
      return [u + x, y + h];
    });
    leading.push(facadeSolid(frame, petal(size * 1.07), depth + 0.12, depth + 0.06, [petal(size * 0.91)]));
    meshes.push(mesh(`rose-panel-${panel}`, glass[(panel - 1) % glass.length],
      facadeSolid(frame, petal(size), glassDepth), pane));
    const jewels = Array.from({ length: 4 }, (_, i) => {
      const [x, h] = polar(size * 0.51, angle + i * tau / 4);
      return facadeSolid(frame, translateRing(circle(size * 0.22, 12), u + x, y + h), depth + 0.1);
    });
    meshes.push(mesh(`rose-panel-${panel}-jewels`, glass[(panel + 2) % glass.length],
      mergedGeometry(jewels), pane));
  }
  meshes.push(mesh('rose-window-lead-tracery', '#55525a', mergedGeometry(leading), { roughness: 0.58, metalness: 0.84 }));
  return meshes;
}
