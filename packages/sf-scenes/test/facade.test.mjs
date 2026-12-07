import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame } from '@vim3d/core';
import { updateProceduralGeometry } from '@vim3d/threejs/esm/geometry.js';
import { Group, MeshBasicMaterial } from 'three';
import { facadeGeometry, facadeLayout, wallFrame } from '../src/facade.mjs';
import { victorianParts } from '../src/victorian.mjs';
import { countGeometryNodes, serializeObjects } from '../src/vim3d.mjs';

const triangles = ({ positions, indices }) => Array.from({ length: indices.length / 3 }, (_, i) =>
  indices.slice(i * 3, i * 3 + 3).map(vertex => positions.slice(vertex * 3, vertex * 3 + 3)));

function contains([a, b, c], x, y) {
  const cross = ([px, py], [qx, qy]) => (qx - px) * (y - py) - (qy - py) * (x - px);
  const values = [cross(a, b), cross(b, c), cross(c, a)];
  return values.every(v => v >= 0) || values.every(v => v <= 0);
}

test('facade layout repeats window bays on explicit floors with seeded Victorian doors', () => {
  const wall = wallFrame([0, 0], [15, 0]);
  const floors = [5, 8, 12];
  const options = { style: 'victorian', seed: 7, facetIndex: 4 };
  const openings = facadeLayout(wall, floors, options);
  assert.deepEqual(facadeLayout(wall, floors, options), openings);
  assert.equal(openings.length, 8);
  const doors = records => records.filter(({ kind }) => kind === 'door');
  assert.deepEqual(doors(openings).map(({ bay, storey }) => [bay, storey]), [[0, 0], [1, 0]]);
  assert.notDeepEqual(doors(openings), doors(facadeLayout(wall, floors, { ...options, seed: 8 })));
  assert.deepEqual(JSON.parse(JSON.stringify(openings)), openings);
  assert.ok(openings.every(({ facetIndex, u: [left, right], v: [bottom, top], depth, mode, storey }) =>
    facetIndex === 4 && depth === 0.2 && mode === 'inset'
    && 0 < left && left < right && right < 15 && floors[storey] < bottom && bottom < top && top < floors[storey + 1]));
  assert.ok(openings.filter(({ kind }) => kind === 'window').every(({ doubleHung }) => doubleHung));
  assert.ok(facadeLayout(wall, floors).every(({ kind, doubleHung }) => kind === 'window' && !doubleHung));
  const [sized] = facadeLayout(wall, floors, { width: 0.75, height: 1.25, depth: 0.1 });
  assert.equal(sized.u[1] - sized.u[0], 0.75);
  assert.ok(Math.abs(sized.v[1] - sized.v[0] - 1.25) < 1e-9);
  assert.equal(sized.depth, 0.1);
});

test('wall panels leave openings, glaze behind them, and optionally emit closed boxes', () => {
  for (const outward of [1, -1]) {
    const wall = wallFrame([0, 0], [7.5, 0], outward);
    const openings = facadeLayout(wall, [0, 3, 6], { style: 'victorian', mode: 'cut' });
    const normal = facadeGeometry(wall, 0, 6, openings);
    const cut = facadeGeometry(wall, 0, 6, openings, { glazing: false, emitBooleanCutters: true });
    assert.equal(normal.cutters, undefined);
    assert.deepEqual(cut.siding, normal.siding);
    const front = triangles(normal.siding).filter(triangle => triangle.every(([, , z]) => z === 0));
    const area = front.reduce((sum, [[ax, ay], [bx, by], [cx, cy]]) =>
      sum + ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2, 0);
    const apertureArea = openings.reduce((sum, { u: [l, r], v: [b, t] }) => sum + (r - l) * (t - b), 0);
    assert.ok(Math.abs(-outward * area - (7.5 * 6 - apertureArea)) < 1e-9);
    assert.ok(front.some(triangle => contains(triangle, 0.1, 0.1)));
    assert.equal(cut.cutters.length, openings.length);
    for (const [i, { u: [left, right], v: [bottom, top], kind }] of openings.entries()) {
      const x = (left + right) / 2, y = (bottom + top) / 2;
      assert.ok(!front.some(triangle => contains(triangle, x, y)));
      assert.ok(triangles(normal.infill).some(triangle =>
        triangle.every(([, , z]) => z === 0.2 * outward) && contains(triangle, x, y)));
      assert.equal(triangles(cut.infill).some(triangle => contains(triangle, x, y)), kind === 'door');
      const edges = new Map();
      for (const triangle of triangles(cut.cutters[i])) {
        for (let j = 0; j < 3; j++) {
          const key = [triangle[j].join(','), triangle[(j + 1) % 3].join(',')].sort().join('/');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      }
      assert.equal(edges.size, 18);
      assert.ok([...edges.values()].every(count => count === 2));
    }
  }
});

test('inset mode keeps a single wall panel and mounts the glass behind its frame', () => {
  const wall = wallFrame([0, 0], [7.5, 0]);
  const openings = facadeLayout(wall, [0, 3], { style: 'victorian' });
  const inset = facadeGeometry(wall, 0, 3, openings, { emitBooleanCutters: true });
  assert.deepEqual(inset.siding, facadeGeometry(wall, 0, 3, []).siding);
  assert.equal(triangles(inset.siding).length, 2);
  const z = ({ positions }) => positions.filter((_, i) => i % 3 === 2);
  assert.ok(z(inset.infill).every(depth => depth === -0.005));
  const { u: [l, r], v: [b, t] } = openings.find(({ kind }) => kind === 'window');
  assert.ok(triangles(inset.trim).some(triangle =>
    triangle.every(([, , depth]) => depth < -0.005) && contains(triangle, (l + r) / 2, (b + t) / 2)));
  assert.deepEqual(inset.cutters, facadeGeometry(wall, 0, 3,
    openings.map(opening => ({ ...opening, mode: 'cut' })), { emitBooleanCutters: true }).cutters);
});

test('Victorian frontage and projecting bay both remove their backing at window centers', () => {
  const input = {
    id: 'test-row', ring: [[0, 0], [7.5, 0], [7.5, 10], [0, 10]], height: 9, base: 0,
    streets: [[[-20, -9], [50, -9]]], options: {},
  };
  const parts = victorianParts(input);
  const cut = victorianParts({
    ...input, options: { facade: { cutBuildingIds: [input.id], emitBooleanCutters: true } },
  });
  assert.equal(parts[0].cutters, undefined);
  const walls = parts => parts.filter(({ suffix, geometry }) =>
    (suffix === 'facade' || suffix.startsWith('frontage-')) && geometry.positions)
    .flatMap(({ geometry }) => triangles(geometry));
  const named = cut.map(part => ({ ...part, name: part.suffix }));
  const scene = serializeObjects(named, {});
  assert.equal(countGeometryNodes(named), scene.match(/^node /gm).length);
  assert.equal(scene.match(/^connect .* \/obj\//gm).length, cut.length);
  assert.match(scene, /node \/geo\/facade geo:openings\nset floors 0\nset mode "cut"/);
  assert.match(scene, /geo:merge/);
  assert.match(scene, /connect \/geo\/facade--input-base\/geometry \/geo\/belt-1--input-path\/target/);
  assert.match(scene, /node \/geo\/belt-1 geo:sweep/);
  const compiled = compileScene({ path: 'cut.vim3d', text: `vim3d 2\n${scene}` });
  assert.ok(compiled.value, JSON.stringify(compiled.diagnostics));
  const frame = evaluateFrame(compiled.value, 0);
  assert.ok(frame.value, JSON.stringify(frame.diagnostics));
  const solids = frame.value.objects.filter(({ proceduralGeometry }) => proceduralGeometry?.kind === 'openings');
  assert.deepEqual(solids.map(({ path }) => path).sort(), ['/obj/bay-1', '/obj/facade']);
  assert.ok(solids.every(({ proceduralGeometry }) => proceduralGeometry.base.primitive === 'extrude'));
  const belt = frame.value.objects.find(({ path }) => path === '/obj/belt-1').proceduralGeometry;
  assert.ok(belt.indices.length / 3 < 8);
  const material = new MeshBasicMaterial();
  const cutWalls = solids.flatMap(({ proceduralGeometry }) => {
    const root = new Group();
    updateProceduralGeometry(root, proceduralGeometry, material, () => material);
    const { geometry } = root.children[0];
    const { count } = geometry.drawRange;
    const positions = geometry.attributes.position.array;
    const indices = geometry.index
      ? [...geometry.index.array.slice(0, count)]
      : Array.from({ length: Math.min(count, positions.length / 3) }, (_, i) => i);
    const faces = triangles({ positions: [...positions], indices });
    geometry.dispose();
    return faces;
  });
  material.dispose();
  const insetWalls = walls(parts);
  // Each cutter starts with its front panel, 0.02 m proud of the wall it opens.
  const centers = cut[0].cutters.map(({ positions }) => {
    const corners = [0, 1, 2, 3].map(i => positions.slice(i * 3, i * 3 + 3));
    const center = [0, 1, 2].map(axis => corners.reduce((sum, corner) => sum + corner[axis], 0) / 4);
    const [a, b, c] = corners;
    let normal = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const length = Math.hypot(...normal);
    normal = normal.map(value => value / length);
    return { center, normal };
  });
  assert.ok(centers.some(({ center: [, , z] }) => Math.abs(z) < 0.03));
  assert.ok(centers.some(({ center: [, , z] }) => z < -0.3));
  const covers = ({ center, normal }) => triangle => {
    const [a, b, c] = triangle;
    const offset = (center[0] - a[0]) * normal[0] + (center[1] - a[1]) * normal[1] + (center[2] - a[2]) * normal[2];
    const point = center.map((value, axis) => value - normal[axis] * offset);
    if (Math.abs(Math.abs(offset) - 0.02) > 2e-3) return false;
    if ([b, c].some(p => Math.abs((p[0] - a[0]) * normal[0] + (p[1] - a[1]) * normal[1] + (p[2] - a[2]) * normal[2]) > 2e-3)) return false;
    const side = (p, q) => {
      const cross = [
        (q[1] - p[1]) * (point[2] - p[2]) - (q[2] - p[2]) * (point[1] - p[1]),
        (q[2] - p[2]) * (point[0] - p[0]) - (q[0] - p[0]) * (point[2] - p[2]),
        (q[0] - p[0]) * (point[1] - p[1]) - (q[1] - p[1]) * (point[0] - p[0]),
      ];
      return Math.sign(cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2]);
    };
    const signs = [side(a, b), side(b, c), side(c, a)];
    return signs.every(sign => sign >= 0) || signs.every(sign => sign <= 0);
  };
  for (const cutter of centers) {
    assert.ok(!cutWalls.some(covers(cutter)));
    assert.ok(insetWalls.some(covers(cutter)));
  }
});

test('projected belt course stays on the street facade after serialization rounds the plane', () => {
  const parts = victorianParts({
    id: 'test-row', ring: [[0, 1e-7], [7.5, 0], [7.5, 10], [0, 10]], height: 9, base: 0,
    streets: [[[-20, -9], [50, -9]]], options: { facade: { mode: 'cut' } },
  });
  const scene = serializeObjects(parts.map(part => ({ ...part, name: part.suffix })), {});
  const compiled = compileScene({ path: 'rounded-course.vim3d', text: `vim3d 2\n${scene}` });
  assert.ok(compiled.value, JSON.stringify(compiled.diagnostics));
  const frame = evaluateFrame(compiled.value, 0);
  assert.ok(frame.value, JSON.stringify(frame.diagnostics));
  const belt = frame.value.objects.find(({ path }) => path === '/obj/belt-1').proceduralGeometry;
  const depths = belt.positions.filter((_, i) => i % 3 === 2);
  assert.ok(depths.length > 0 && depths.every(z => z > -0.2 && z < 0.01));
});

test('deep cut recesses keep bay glazing in front of its backing facade', () => {
  const parts = victorianParts({
    id: 'test-row', ring: [[0, 0], [7.5, 0], [7.5, 10], [0, 10]], height: 9, base: 0,
    streets: [[[-20, -9], [50, -9]]], options: { facade: { mode: 'cut', depth: 1.2 } },
  });
  const depths = parts.find(({ suffix }) => suffix === 'windows').geometry.positions
    .filter((_, i) => i % 3 === 2);
  assert.ok(depths.some(z => Math.abs(z - 1.2) < 1e-3));
  assert.ok(depths.some(z => z < -0.3));
  assert.ok(depths.every(z => Math.abs(z - 1.2) < 1e-3 || z <= 0));
});
