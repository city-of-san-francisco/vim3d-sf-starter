import { extent, scanline } from './geometry.mjs';
import { footprintWalls, openRing, surfaceMesh } from './meshes.mjs';

const heightM = 93.6;
const stone = '#e0d9c9';
const granite = '#aaa399';
const lead = '#505953';
const gilt = '#c5a253';
const glass = '#474c47';
const stoneMaterial = 'stone-facade';

function footprintFrame(outer) {
  let best;
  for (const [i, point] of outer.entries()) {
    const [x, z] = outer[(i + 1) % outer.length].map((value, j) => value - point[j]);
    const length = Math.hypot(x, z);
    if (!length) continue;
    const u = [x / length, z / length], v = [-u[1], u[0]];
    const project = ([x, z]) => [x * u[0] + z * u[1], x * v[0] + z * v[1]];
    const [left, bottom, right, top] = extent(outer.map(project));
    const area = (right - left) * (top - bottom);
    if (!best || area < best.area) best = { u, v, area, width: right - left, length: top - bottom };
  }
  let { u, v, width, length } = best;
  if (width > length) [u, v, width, length] = [v, u.map(value => -value), length, width];
  if (u[0] < 0) [u, v] = [u, v].map(axis => axis.map(value => -value));
  const [left, bottom, right, top] = extent(outer.map(([x, z]) => [x * u[0] + z * u[1], x * v[0] + z * v[1]]));
  const across = (left + right) / 2, along = (bottom + top) / 2;
  const scene = (x, z) => [(x + across) * u[0] + (z + along) * v[0], (x + across) * u[1] + (z + along) * v[1]];
  const local = ([x, z]) => [x * u[0] + z * u[1] - across, x * v[0] + z * v[1] - along];
  return { scene, local, width, length };
}

function rectangle(x, z, width, length) {
  return [[x - width / 2, z - length / 2], [x + width / 2, z - length / 2],
    [x + width / 2, z + length / 2], [x - width / 2, z + length / 2]];
}

function merge(meshes) {
  const positions = [], indices = [];
  for (const mesh of meshes) {
    const offset = positions.length / 3;
    for (const value of mesh.positions) positions.push(value);
    for (const index of mesh.indices ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)) {
      indices.push(offset + index);
    }
  }
  return { primitive: 'mesh', positions, indices };
}

function recessedEnvelope(ring, halfSpan, [left, right], inset) {
  const points = [];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const dz = b[1] - a[1];
    const cuts = dz === 0 ? [] : [-halfSpan, halfSpan].map(z => (z - a[1]) / dz)
      .filter(t => t > 0 && t < 1).sort((a, b) => a - b);
    const times = [0, ...cuts, 1];
    for (let j = 1; j < times.length; j++) {
      const inside = Math.abs(a[1] + dz * (times[j - 1] + times[j]) / 2) < halfSpan;
      for (const t of times.slice(j - 1, j + 1)) {
        const [x, z] = t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + dz * t];
        points.push([inside ? Math.max(left + inset, Math.min(right - inset, x)) : x, z]);
      }
    }
  }
  return openRing(points);
}

export function cityHallModel({ rings, base, height, heightScale, lod }) {
  const outer = rings[0];
  const { scene, local, width, length } = footprintFrame(outer);
  const outline = outer.map(local);
  const center = scene(0, 0);
  const scale = width / 95;
  const y = metres => base + heightScale * metres;
  const parts = [];
  const add = (suffix, geometry, color, material, roofMaterial) =>
    parts.push({ suffix, geometry, color, material, roofMaterial });
  const extrude = (points, low, high) => ({
    primitive: 'extrude', footprint: points.map(([x, z]) => scene(x, z)), base: y(low), height: y(high) - y(low),
  });
  const block = (points, low, high) => merge([footprintWalls([points.map(([x, z]) => scene(x, z))], y(low), y(high) - y(low)),
    surfaceMesh([points.map(([x, z]) => scene(x, z))], y(high))]);
  function turn([x, z], profile, segments, rib = () => 0) {
    const positions = [], indices = [];
    for (const [j, [level, radius]] of profile.entries()) {
      for (let i = 0; i < segments; i++) {
        const theta = i * 2 * Math.PI / segments;
        const r = radius + rib(theta, j);
        const [sx, sz] = scene(x + r * Math.cos(theta), z + r * Math.sin(theta));
        positions.push(sx, y(level), sz);
        if (j) {
          const a = (j - 1) * segments + i, b = (j - 1) * segments + (i + 1) % segments;
          indices.push(a, a + segments, b + segments, a, b + segments, b);
        }
      }
    }
    const [top] = profile.at(-1);
    const cap = positions.length / 3;
    const [sx, sz] = scene(x, z);
    positions.push(sx, y(top), sz);
    for (let i = 0; i < segments; i++) indices.push(cap, cap - segments + (i + 1) % segments, cap - segments + i);
    return { primitive: 'mesh', positions, indices, smooth: true };
  }
  const centered = (suffix, profile, segments, color, rib) => {
    add(suffix, turn([0, 0], profile.map(([level, radius]) => [level, radius * scale]), segments, rib),
      color);
  };
  const refined = lod === 3;
  const [eyeX, eyeZ] = refined ? scene(width * 1.95, 0) : scene(-width * 1.72, length * 0.39);
  const camera = {
    name: 'City-Hall', position: [eyeX, y(refined ? 8 : 67), eyeZ],
    target: [center[0], y(refined ? 44 : 36), center[1]],
  };
  if (lod === 0) {
    add('facade', { primitive: 'extrude', footprint: outer, base, height },
      stone, stoneMaterial, 'flat-roof');
    return { parts, camera };
  }

  const segments = lod === 1 ? 32 : 96;
  const roof = height / heightScale;
  const frontages = scanline([outline], 0)[0];
  const porticoHalfSpan = length * 0.09;
  const inset = width * 0.065;
  const bodyBase = lod >= 2 ? 5 : 0;
  const bodyOutline = lod >= 2 ? recessedEnvelope(outline, porticoHalfSpan, frontages, inset) : outline;
  const courts = [-0.26, 0.26].map(v => rectangle(0, v * length, width * 0.41, length * 0.22));
  const bodyRings = [bodyOutline, ...courts].map(ring => ring.map(([x, z]) => scene(x, z)));
  add('facade', footprintWalls(bodyRings, y(bodyBase), y(roof) - y(bodyBase)), stone, stoneMaterial);
  add('roof', surfaceMesh(bodyRings, y(roof)), lead, 'flat-roof');
  if (bodyBase) add('rusticated-base', extrude(outline, 0, bodyBase), granite, stoneMaterial);

  const pavilions = [];
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    pavilions.push(block(rectangle(s * width * 0.305, t * length * 0.365, width * 0.24, length * 0.21), roof, roof + 4.3));
  }
  if (!refined) add('corner-pavilions', merge(pavilions), stone, stoneMaterial);
  centered('rotunda-base', [[roof, 20.6], [33, 20.6], [35, 18.5], [refined ? 40.5 : 38, 18.5]], segments, stone);
  centered('drum', refined ? [[40.4, 15.3], [55.2, 15.3], [56.4, 17.9], [58.1, 17.9]] :
    [[36, 15.3], [51.8, 15.3], [53, 17.9], [55.5, 17.9]], segments, stone);
  const domeSpring = refined ? 60 : 54;
  const domeRise = refined ? 18 : 24;
  const dome = Array.from({ length: 17 }, (_, i) => {
    const t = i * Math.PI / 32;
    return [domeSpring + domeRise * Math.sin(t), 2.85 + 14.05 * Math.cos(t) ** 1.16];
  });
  const domeRib = (theta, j) =>
    scale * 0.42 * Math.cos(j * Math.PI / 32) * Math.max(0, Math.cos(theta * 12)) ** 5;
  centered('dome', dome, segments, refined ? '#434e5d' : lead, lod >= 2 ? domeRib : undefined);
  centered('lantern', refined ? [[77.8, 3.35], [78.3, 3.75], [78.65, 3.75], [79, 2.4],
    [84, 2.4], [84.3, 3.08], [84.65, 3.08]] :
    [[77, 3.4], [79, 3.9], [80, 2.6], [85, 2.6], [85.6, 3.05], [87.8, 1.8]],
    segments, refined ? '#655641' : stone);
  centered('cupola-and-finial', refined ? [[84.55, 2.92], [85, 2.75], [85.5, 1.88], [86.1, 0.72],
    [86.5, 0.52], [91.75, 0.19], [92.1, 0.29], [92.45, 0.14], [heightM, 0.04]] :
    [[86.5, 2.15], [88.3, 2.0], [90.6, 1.25], [91.8, 0.65], [92.5, 0.60],
    [93.05, 0.29], [heightM, 0.08]], segments, gilt);

  if (lod >= 2) {
    const columns = [], porticos = [], glazing = [], cornices = [], doors = [];
    const column = (x, z, low, high, radius) => turn([x, z], [
      [low, radius * 1.24], [low + 0.5, radius * 1.24], [low + 0.65, radius],
      [high - 0.8, radius * 0.81], [high - 0.6, radius * 1.23], [high, radius * 1.23],
    ], 12);
    const gable = (x, z, halfSpan, halfDepth, eave, peak) => {
      const positions = [], indices = [0, 1, 2, 5, 4, 3, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0];
      for (const u of [x - halfDepth, x + halfDepth]) {
        for (const [v, level] of [[z - halfSpan, eave], [z, peak], [z + halfSpan, eave]]) {
          const [sx, sz] = scene(u, v);
          positions.push(sx, y(level), sz);
        }
      }
      return { positions, indices };
    };
    const wingColumns = [], wingTrim = [], skylights = [], steps = [], entranceGold = [], rakingTrim = [];
    const arch = (x, z, sign, low, shoulder, radius, innerRadius = 0) => {
      const positions = [], indices = [];
      for (let j = 0; j <= 10; j++) {
        const t = Math.PI * j / 10;
        for (const r of [radius, innerRadius]) {
          const [sx, sz] = scene(x, z + r * Math.cos(t));
          positions.push(sx, y(shoulder + r * Math.sin(t)), sz);
        }
        if (j) {
          const a = 2 * (j - 1);
          indices.push(...(sign > 0 ? [a, a + 3, a + 2, a, a + 1, a + 3] : [a, a + 2, a + 3, a, a + 3, a + 1]));
        }
      }
      for (const side of [-1, 1]) {
        const [a, b] = [radius, innerRadius].map(r => z + r * side);
        const rectangle = [Math.min(a, b), Math.max(a, b)].flatMap(v => {
          const [sx, sz] = scene(x, v);
          return [sx, y(low), sz, sx, y(shoulder), sz];
        });
        const offset = positions.length / 3;
        positions.push(...rectangle);
        indices.push(...(sign > 0 ? [0, 1, 3, 0, 3, 2] : [0, 3, 1, 0, 2, 3]).map(i => i + offset));
      }
      return { positions, indices };
    };
    for (const sign of [-1, 1]) {
      const face = sign < 0 ? frontages[0] : frontages[1];
      const x = face - sign * inset * 0.45;
      const edge = v => scanline([outline], v).at(sign < 0 ? 0 : -1)?.[sign < 0 ? 0 : 1];
      for (const fraction of [-0.78, -0.47, -0.16, 0.16, 0.47, 0.78]) {
        columns.push(column(x, fraction * porticoHalfSpan, refined ? 8.2 : 5.2, refined ? 25.4 : 22.9, 1.02 * scale));
      }
      porticos.push(block(rectangle(x, 0, inset * 0.93, porticoHalfSpan * 1.91),
        refined ? 25.3 : 22.8, refined ? 27.2 : 24.4));
      porticos.push(gable(x, 0, porticoHalfSpan * 0.96, inset * 0.44, refined ? 27.2 : 24.4, refined ? 33.5 : 30.3));
      if (refined) {
        const front = x + sign * inset * 0.44;
        const podiumX = (front + face - sign * inset) / 2;
        const podiumDepth = Math.abs(front - face + sign * inset) + 0.1;
        porticos.push(block(rectangle(podiumX, 0, podiumDepth, porticoHalfSpan * 1.87), 1, 8.2));
        entranceGold.push(block(rectangle(front + sign * 0.2, 0, 0.42, porticoHalfSpan * 1.77), 7.85, 8.25));
        const rake = gable(x, 0, porticoHalfSpan * 1.01, inset * 0.47, 27.15, 34);
        const positions = [...rake.positions];
        for (let j = 0; j < rake.positions.length; j += 3) {
          positions.push(rake.positions[j], rake.positions[j + 1] - (y(0.52) - base), rake.positions[j + 2]);
        }
        const indices = [];
        for (const a of [0, 1]) {
          indices.push(a, a + 3, a + 4, a, a + 4, a + 1);
          indices.push(a, a + 1, a + 7, a, a + 7, a + 6, a + 3, a + 9, a + 10, a + 3, a + 10, a + 4);
        }
        rakingTrim.push({ positions, indices });
        for (let i = 0; i < 4; i++) {
          const depth = 5.2 - i * 1.18;
          steps.push(block(rectangle(front + sign * depth / 2, 0, depth, porticoHalfSpan * 1.83), 0, (i + 1) * 0.29));
        }
        for (const v of [-0.54, 0, 0.54].map(f => f * porticoHalfSpan)) {
          doors.push(arch(front + sign * 0.07, v, sign, 1.15, 5.3, 1.96));
          entranceGold.push(arch(front + sign * 0.1, v, sign, 1.15, 5.3, 1.87, 1.69));
        }
        for (const end of [-1, 1]) {
          const inner = porticoHalfSpan * 1.01, outer = length * 0.464;
          const bays = 10, pitch = (outer - inner) / bays;
          const alignment = edge(end * (inner + 2 * pitch));
          const columnX = alignment + sign * 1.3;
          const run = (depth, low, high, offset, from = inner, to = outer) =>
            block(rectangle(columnX + sign * offset, end * (from + to) / 2, depth, to - from), low, high);
          for (let j = 0; j < bays; j++) {
            const v = end * (inner + (j + 0.5) * pitch);
            wingColumns.push(column(columnX, v, 7.8, 21.5, 0.74 * scale));
          }
          wingTrim.push(run(3.6, 0, 7.1, -2), run(3.7, 6.9, 7.8, -0.58), run(3.9, 21.45, 23.3, -0.56),
            run(2.7, 23.3, 25.7, -0.82), run(3.1, 25.7, 26.1, -0.72));
          for (const level of [1.9, 3.25, 4.6, 5.95]) {
            wingTrim.push(run(3.9, level, level + 0.19, -2));
          }
          for (let j = 0; j < bays; j++) {
            const [from, to] = [j + 0.15, j + 0.85].map(n => inner + n * pitch);
            wingTrim.push(run(0.48, 24, 25.35, 0.48, from, to));
          }
          const pavilion = outer - pitch * 1.45;
          wingTrim.push(run(2.7, 7.75, 24.1, -0.8, pavilion - pitch * 0.87, pavilion + pitch * 0.87),
            gable(columnX + sign * 0.62, end * pavilion, pitch * 1.02, 2.05, 24.1, 26.7));
          for (let j = 0; j < bays * 2; j++) {
            const [from, to] = [j + 0.08, j + 0.92].map(n => inner + n * pitch / 2);
            const glassPoints = [[columnX - sign * 3.4, from, roof + 0.06], [columnX - sign * 7.2, from, roof + 1.15],
              [columnX - sign * 7.2, to, roof + 1.15], [columnX - sign * 3.4, to, roof + 0.06]];
            const positions = glassPoints.flatMap(([u, v, level]) => {
              const [sx, sz] = scene(u, end * v);
              return [sx, y(level), sz];
            });
            skylights.push({ positions, indices: sign * end > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2] });
          }
        }
      } else {
        for (const v of [-0.53, 0, 0.53].map(f => f * porticoHalfSpan)) {
          doors.push(block(rectangle(face - sign * (inset - 0.1), v, 0.35, 2.7 * scale), 5.2, 16));
        }
      }
      for (let i = -11; i <= 11; i++) {
        const v = i * length * 0.039;
        if (Math.abs(v) <= porticoHalfSpan + 2) continue;
        const vs = [v - 0.9 * scale, v + 0.9 * scale];
        const xs = vs.map(vv => edge(vv));
        if (xs.some(x => x === undefined) || Math.abs(xs[0] - xs[1]) > 1) continue;
        for (const [low, high] of [[7, 10.3], [13.1, 18.3], [20.8, 23.1]]) {
          const positions = vs.flatMap((vv, i) => {
            const [sx, sz] = scene(xs[i] + sign * 0.08, vv);
            return [sx, y(low), sz, sx, y(high), sz];
          });
          glazing.push({ positions, indices: sign > 0 ? [0, 1, 3, 0, 3, 2] : [0, 3, 1, 0, 2, 3] });
        }
      }
    }
    for (let i = 0; i < 16; i++) {
      const theta = i * Math.PI / 8;
      const point = radius => [scale * radius * Math.cos(theta), scale * radius * Math.sin(theta)];
      if (refined) {
        for (const offset of [-0.048, 0.048]) {
          columns.push(column(15.8 * scale * Math.cos(theta + offset),
            15.8 * scale * Math.sin(theta + offset), 40.5, 55.85, 0.52 * scale));
        }
      } else columns.push(column(...point(15.7), 38, 52.5, 0.91 * scale));
      const mid = theta + Math.PI / 16;
      const points = [-0.077, 0.077].map(offset => {
        const a = mid + offset;
        return scene(15.42 * scale * Math.cos(a), 15.42 * scale * Math.sin(a));
      });
      const [a, b] = points;
      glazing.push({ positions: [...[a, b].flatMap(([x, z]) => [x, y(refined ? 42.1 : 40), z, x, y(refined ? 53.9 : 49.3), z])],
        indices: [0, 1, 3, 0, 3, 2] });
    }
    if (!refined) {
      for (let i = 0; i < 8; i++) {
        const theta = i * Math.PI / 4;
        columns.push(column(scale * 2.77 * Math.cos(theta), scale * 2.77 * Math.sin(theta), 79.8, 85.3, 0.3 * scale));
      }
    }
    for (const level of [26.4, 27.1]) {
      cornices.push(footprintWalls([bodyOutline.map(([x, z]) => scene(x * 1.003, z * 1.003))], y(level), y(0.44) - base));
    }
    add('porticos-and-pediments', merge(porticos), stone, stoneMaterial);
    add('colonnades', { ...merge(columns), smooth: true }, stone);
    add('entrance-recesses', merge(doors), refined ? '#2d352f' : glass);
    add('glazing', merge(glazing), glass);
    add('cornices', merge(cornices), granite);
    const domeBand = refined ? domeSpring - 0.3 : 53.8;
    const domeTrim = [turn([0, 0], [[domeBand, 17.91 * scale], [domeBand + 0.35, 17.91 * scale]], segments)];
    for (let i = 0; i < 12; i++) {
      const positions = [], indices = [];
      for (const [j, [level, radius]] of dome.entries()) {
        for (const direction of [-1, 1]) {
          const angle = i * Math.PI / 6 + direction * 0.007;
          const r = radius * scale + domeRib(angle, j) + 0.035;
          const [x, z] = scene(r * Math.cos(angle), r * Math.sin(angle));
          positions.push(x, y(level), z);
        }
        const a = 2 * (j - 1);
        if (j) indices.push(a, a + 2, a + 3, a, a + 3, a + 1);
      }
      domeTrim.push({ positions, indices });
    }
    add('gilded-bands', merge(domeTrim), gilt);
    centered('lantern-gilt', refined ? [[78.32, 3.78], [78.66, 3.61]] : [[79.3, 3.66], [79.65, 3.45]], segments, gilt);
    if (refined) {
      add('wing-colonnades', { ...merge(wingColumns), smooth: true }, stone);
      add('wing-entablatures-and-pavilions', merge(wingTrim), stone, stoneMaterial);
      add('roof-skylights', merge(skylights), '#526e82');
      add('entrance-steps', merge(steps), granite);
      add('entrance-gilt', merge(entranceGold), gilt);
      add('raking-cornice', merge(rakingTrim), stone);
      centered('drum-podium-mouldings', [[34.8, 20.15], [35.5, 20.15], [35.5, 18.95], [39.85, 18.95],
        [40, 19.25], [40.55, 19.25]], segments, stone);
      centered('drum-attic-and-cornice', [[55.2, 17.2], [55.75, 18.15], [56.4, 18.15], [56.7, 17.45],
        [59.1, 17.45], [59.4, 17.8], [59.9, 17.8]], segments, stone);
      const balusters = [], medallions = [], lantern = [];
      for (let j = 0; j < 48; j++) {
        const angle = 2 * Math.PI * j / 48;
        const radial = radius => [radius * scale * Math.cos(angle), radius * scale * Math.sin(angle)];
        const tall = j % 3 === 0;
        balusters.push(turn(radial(17.65), [[59.1, 0.24], [60, 0.19], [tall ? 61.6 : 60.25, 0.06]], 8));
        if (j % 4 === 2) {
          const at = (level, tangent) => {
            const rise = (level - domeSpring) / domeRise;
            const [x, z] = radial(2.93 + 14.05 * (1 - rise ** 2) ** 0.58);
            const [sx, sz] = scene(x - tangent * Math.sin(angle), z + tangent * Math.cos(angle));
            return [sx, y(level), sz];
          };
          const medallionLevel = domeSpring + domeRise * 0.52;
          const positions = at(medallionLevel, 0);
          const indices = [];
          for (let i = 0; i < 10; i++) {
            const t = 2 * Math.PI * i / 10;
            positions.push(...at(medallionLevel + 0.68 * Math.sin(t), 0.49 * Math.cos(t)));
            indices.push(0, (i + 1) % 10 + 1, i + 1);
          }
          medallions.push({ positions, indices });
        }
        if (j % 6 === 0) lantern.push(column(...radial(2.82), 78.7, 84.35, 0.32 * scale));
      }
      add('drum-balustrade-and-finials', merge(balusters), stone);
      add('dome-medallions', merge(medallions), gilt);
      add('gilded-lantern-columns', { ...merge(lantern), smooth: true }, gilt);
    }
  }
  return { parts, camera };
}
