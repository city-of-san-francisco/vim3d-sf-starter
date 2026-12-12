import graph from '../../districts/golden-gate-bridge.fbp.json' with { type: 'json' };
import { bridgeModel } from '../../src/bridges.mjs';
import { localProjection } from '../../src/geometry.mjs';
import { serializeObjects } from '../../src/vim3d.mjs';

const { origin, options } = Object.fromEntries(graph.nodes.find(({ name }) => name === 'bridge').props
  .map(({ name, value }) => [name, value]));
const projection = localProjection(origin);
const { start, end, supports, id } = options.sections[0];
const [sx, sz] = projection.scene(projection.eastNorth(start));
const [ex, ez] = projection.scene(projection.eastNorth(end));
const span = Math.hypot(ex - sx, ez - sz);
const scale = 190 / span;
const dx = (ex - sx) / span, dz = (ez - sz) / span;
const { meshes } = bridgeModel(origin, options);

function local(x, y, z) {
  return [95 - scale * ((x - sx) * dx + (z - sz) * dz), y * scale, scale * ((x - sx) * dz - (z - sz) * dx)];
}

// The companion pixel-art scene's jagged shoreline and paired headland lobes.
function profile(z, phase) {
  const x = z * 2.5;
  const jag = 7 * Math.sin(x * 0.09 + phase) + 4 * Math.sin(x * 0.23 + 2 * phase) + 2 * Math.sin(x * 0.51 + 3 * phase);
  const head = 14 * Math.exp(-(((x + 55) / 38) ** 2)) + 8 * Math.exp(-(((x - 70) / 30) ** 2));
  return (jag - head) / 2.5;
}

function headland(name, side, phase) {
  const positions = [], indices = [], colors = [];
  const width = 72, depth = 31;
  for (let j = 0; j <= depth; j++) {
    const d = j * 4.2;
    for (let i = 0; i <= width; i++) {
      const z = i * 4 - 178;
      const coast = (side < 0 ? 76 : 84) + profile(z, phase)
        + 24 * (1 - Math.exp(-(((z + 19) / 82) ** 2)));
      const ridge = (side < 0 ? 31 : 12) * Math.exp(-(((z + 56) / 85) ** 2))
        + (side < 0 ? 16 : 19) * Math.exp(-(((z - 63) / 62) ** 2));
      const rough = Math.sin(z * 0.155 + d * 0.108) * Math.sin(d * 0.13 - z * 0.11);
      const y = -0.9 + Math.min(d / 7, 1) * 3.9
        + (1 - Math.exp(-((d / 26) ** 2))) * (ridge + 3.5 * rough);
      positions.push(side * (coast + d), y, z);
      const turf = Math.min(1, Math.max(0, (y - 2) / 5 + rough * 0.09));
      const light = 0.84 + 0.15 * rough + 0.14 * Math.sin(d * 0.17 + z * 0.06);
      const rock = [0.40, 0.31, 0.24], grass = side < 0 ? [0.27, 0.37, 0.20] : [0.42, 0.39, 0.23];
      colors.push(...rock.map((channel, k) => (channel + turf * (grass[k] - channel)) * light));
      if (i && j) {
        const a = j * (width + 1) + i, b = a - width - 1;
        indices.push(...(side > 0 ? [b - 1, b, a, b - 1, a, a - 1] : [b - 1, a, b, b - 1, a - 1, a]));
      }
    }
  }
  return { name, color: '#ffffff', geometry: { primitive: 'mesh', positions, indices, colors, smooth: true } };
}

export function landscape() {
  const bridge = meshes.map(({ name, color, geometry }) => {
    const positions = [];
    for (let i = 0; i < geometry.positions.length; i += 3) {
      positions.push(...local(...geometry.positions.slice(i, i + 3)));
    }
    return { name, color: color === options.structureColor ? '#c34626' : color, geometry: { ...geometry, positions } };
  });
  const total = supports.slice(1).reduce((sum, { spanM }) => sum + spanM, 0);
  const towers = [supports[1].spanM, supports[1].spanM + supports[2].spanM].map((at, i) => [
    i === 0 ? 'south' : 'north', 95 - 190 * at / total, supports[i + 1].tower.heightM * scale, supports[i + 1].offsetM * scale,
  ]);
  const beacons = towers.map(([name, x, y, z], i) => `beacon ${name}-beacon ${x} ${y + 0.65} ${z} ${i ? 0 : 0.5}`);
  const footings = towers.map(([name, x]) => `block ${id}-${name}-footing ${x - 1.5} -1 -3.2 0.3 0.38 0.64 0.22 0.19 0.16`);
  return [serializeObjects([headland('marin-headlands', -1, 2.1), headland('fort-point-shore', 1, 0.7), ...bridge], {}),
    ...footings, ...beacons].join('\n');
}

export function assembleScene(text) {
  return text.replace('include landscape.vim3d', () => landscape());
}
