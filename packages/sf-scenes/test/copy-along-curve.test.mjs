import assert from 'node:assert/strict';
import test from 'node:test';
import { itemSeed } from '@fbp/spec';
import { buildingLots, copyAlongCurve } from '../src/arch/copy-along-curve.mjs';
import { offsetCurves } from '../src/arch/curve-clearance.mjs';
import { offsetCurve } from '../src/arch/curve-offset.mjs';
import { heightSampler } from '../src/arch/heightfield.mjs';
import { lotCollision } from '../src/arch/lot-collision.mjs';
import { copiedBuildingMeshes } from '../src/arch/placed-buildings.mjs';
import { file, readJson } from '../src/files.mjs';
import { districtGraph, executeDistrict, executeLayer } from '../src/map-graph.mjs';
import { evaluateGeometry } from '../src/native-geometry.mjs';
import { groundTopM } from '../src/surface.mjs';

const curve = { kind: 'curve', id: 'road', vertices: [[0, 2, 0], [12, 8, 0], [24, 3, 0]] };
const grid = { columns: 2, rows: 2, origin: [0, -10], spacing: [24, 20], heights: [0, 24, 20, 44] };
const rounded = vertices => vertices.map(point => point.map(value => Number(value.toFixed(12)) || 0));

test('signed offsets keep heights, use miters or bevels, and preserve closed curves', () => {
  const bend = { ...curve, vertices: [[0, 2, 0], [4, 8, 0], [4, 3, 4]] };
  const result = offsetCurve(bend, 1);
  assert.deepEqual(result, evaluateGeometry('geo:offset', { curve: bend, distance: 1 }).curve);
  assert.deepEqual({ ...result, vertices: rounded(result.vertices) }, { ...bend, vertices: [[0, 2, -1], [5, 8, -1], [5, 3, 4]] });
  assert.deepEqual(rounded(offsetCurve(bend, -1).vertices), [[0, 2, 1], [3, 8, 1], [3, 3, 4]]);
  assert.deepEqual(offsetCurve(bend, 1, 1).vertices, [[0, 2, -1], [4, 8, -1], [5, 8, 0], [5, 3, 4]]);
  const closed = offsetCurve({ ...bend, vertices: [...bend.vertices, [0, 5, 4], [0, 2, 0]] }, -1);
  assert.deepEqual(rounded(closed.vertices), [[1, 2, 1], [3, 8, 1], [3, 3, 3], [1, 5, 3], [1, 2, 1]]);
  assert.deepEqual(bend.vertices, [[0, 2, 0], [4, 8, 0], [4, 3, 4]]);
});

test('a closed offset bevel crosses the vertical seam at the closing elevation', () => {
  const curve = { kind: 'curve', vertices: [[0, 2, 0], [0, 8, 0], [4, 3, 0], [4, 4, 4], [0, 5, 4], [0, 2, 0]] };
  const { vertices } = offsetCurve(curve, 1, 1);
  assert.deepEqual(vertices.slice(0, 3), [[0, 2, -1], [0, 8, -1], [4, 3, -1]]);
  assert.deepEqual(vertices.slice(-2), [[-1, 2, 0], [0, 2, -1]]);
});

test('zero and nonzero offsets preserve vertical runs and their elevations', () => {
  const step = { ...curve, vertices: [[0, 2, 0], [0, 4, 0], [4, 8, 0], [4, 11, 0], [4, 3, 4], [4, 1, 4]] };
  assert.deepEqual(offsetCurve(step, 0), step);
  assert.deepEqual(rounded(offsetCurve(step, 1).vertices), [
    [0, 2, -1], [0, 4, -1], [5, 8, -1], [5, 11, -1], [5, 3, 4], [5, 1, 4],
  ]);
  const vertical = { ...step, vertices: step.vertices.slice(0, 2) };
  assert.deepEqual(offsetCurve(vertical, -3), vertical);
});

test('copies sit on both sides, face the road, and sample terrain at lot centers', () => {
  const footprint = [[[10, 10], [12, 10], [10, 14]]];
  const { meshes } = copyAlongCurve({ curve, heightfield: grid, footprint }, { setbackM: 6, floors: [2, 2] });
  assert.deepEqual(meshes.map(mesh => mesh.center), [[6, -6], [18, -6], [6, 6], [18, 6]]);
  assert.deepEqual(meshes.map(mesh => Number(mesh.geometry.base.toFixed(9))), [10, 22, 22, 34]);
  assert.deepEqual(meshes.map(mesh => mesh.geometry.height), [6, 6, 6, 6]);
  assert.deepEqual(meshes[0].geometry.footprint, [[5, -8], [7, -8], [5, -4]]);
  assert.deepEqual(meshes[2].geometry.footprint, [[7, 8], [5, 8], [7, 4]]);
  const north = { ...curve, vertices: [[0, 0, 0], [0, 0, -12]] };
  const [one] = copyAlongCurve({ curve: north, footprint }, { side: 'left', setbackM: 6 }).meshes;
  assert.deepEqual(one.geometry.footprint, [[-8, -5], [-8, -7], [-4, -5]]);
  assert.equal(one.geometry.base, groundTopM);
  assert.deepEqual(copyAlongCurve({ curve, heightfield: { ...grid, noData: grid.heights.map(() => true) } }).meshes, []);
});

test('copy jitter and gen:building plan selection are seeded and capped', () => {
  const floorPlans = [{ method: 'rectangle', widthM: 6, depthM: 8 },
    { method: 'l-system', axiom: 'FF+F+F-F+F+FF', stepM: 2 }];
  const options = { spacing: 3, spacingJitterM: 0.3, sizeJitter: 0.2, floors: [1, 3], floorPlans };
  const left = copyAlongCurve({ curve }, { ...options, side: 'left' }).meshes;
  const { meshes } = copyAlongCurve({ curve }, options);
  assert.deepEqual(meshes, copyAlongCurve({ curve }, options).meshes);
  assert.deepEqual(meshes.slice(0, left.length), left);
  assert.notDeepEqual(meshes, copyAlongCurve({ curve }, { ...options, seed: 42 }).meshes);
  assert.deepEqual(new Set(meshes.map(mesh => mesh.geometry.footprint.length)), new Set([4, 8]));
  assert.ok(meshes.every(mesh => [3, 6, 9].includes(mesh.geometry.height)));
  assert.ok(left.every((mesh, i) => Math.abs(mesh.center[0] - (i + 0.5) * 3) <= 0.3));
  assert.throws(() => copyAlongCurve({ curve }, { spacing: 0.001 }), /512 building budget/);
});

test('terrain subdivisions do not distort the lot baseline at a road turn', () => {
  const turn = { kind: 'curve', vertices: [[0, 0, 0], [24, 0, 0], [24, 0, 24]] };
  const draped = { ...turn, vertices: [[0, 0, 0], [23, 6, 0], [24, 4, 0], [24, 8, 1], [24, 0, 24]] };
  assert.deepEqual(copyAlongCurve({ curve: draped }), copyAlongCurve({ curve: turn }));
});

test('a collapsed inner setback leaves the outer row in place', () => {
  const loop = { kind: 'curve', vertices: [[0, 0, 0], [18, 0, 0], [18, 0, 18], [0, 0, 18], [0, 0, 0]] };
  const { meshes } = copyAlongCurve({ curve: loop });
  assert.equal(meshes.length, 12);
  assert.deepEqual(meshes, copyAlongCurve({ curve: loop }, { side: 'left' }).meshes);
  assert.deepEqual(copyAlongCurve({ curve: loop }, { side: 'right' }).meshes, []);
});

function assertClearance(pieces, road, distance) {
  for (const { vertices } of pieces) for (let i = 1; i < vertices.length; i++) {
    const [ax, , az] = vertices[i - 1], [bx, , bz] = vertices[i];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const x = ax + t * (bx - ax), z = az + t * (bz - az);
      for (let j = 1; j < road.vertices.length; j++) {
        const [cx, , cz] = road.vertices[j - 1], [dx, , dz] = road.vertices[j];
        const u = Math.max(0, Math.min(1, ((x - cx) * (dx - cx) + (z - cz) * (dz - cz)) / ((dx - cx) ** 2 + (dz - cz) ** 2)));
        assert.ok(Math.hypot(x - cx - u * (dx - cx), z - cz - u * (dz - cz)) >= distance - 1e-8);
      }
    }
  }
}

test('offset trims the inner loop at the original demo road bend', () => {
  const vertices = [[-49,-41],[-35,-46],[-20,-43],[-4,-34],[8,-23],[8,-14],[-4,-6],[-17,1],
    [-18,9],[-7,16],[12,18],[28,22],[35,32],[30,41],[17,46]];
  const centerline = { kind: 'curve', vertices: vertices.map(([x, z]) => [x, 0, z]) };
  const pieces = offsetCurves(centerline, 8);
  const left = pieces.flatMap(({ vertices }) => vertices.slice(1).map((b, i) => [vertices[i], b]));
  const [right] = offsetCurves(centerline, -8);
  assert.equal(pieces.length, 2);
  assert.equal(right.vertices.length, vertices.length);
  assertClearance(pieces, centerline, 8);
  const cross = ([x, , z], [ax, , az], [bx, , bz]) => (ax - x) * (bz - z) - (az - z) * (bx - x);
  for (const [[a, b], i] of left.map((edge, i) => [edge, i])) {
    for (const [c, d] of left.slice(i + 1)) {
      assert.ok(cross(a, b, c) * cross(a, b, d) >= -1e-8 || cross(c, d, a) * cross(c, d, b) >= -1e-8);
    }
  }
});

test('an intentional figure-eight crossing keeps the lots on both passes', () => {
  const road = { kind: 'curve', vertices: [[-24, 0, -16], [24, 0, 16], [-24, 0, 16], [24, 0, -16]] };
  for (const distance of [3, -3]) {
    const pieces = offsetCurves(road, distance);
    assert.equal(pieces.length, 3);
    assertClearance(pieces, road, 3);
  }
  const { meshes } = copyAlongCurve({ curve: road }, { setbackM: 3, spacing: 8 });
  for (const side of ['left', 'right']) {
    const row = meshes.filter(mesh => mesh.name.includes(side));
    assert.ok(row.length >= 16);
    assert.ok(row.some(({ center: [x, z] }) => x > 8 && z > 5 && z < 12));
    assert.ok(row.some(({ center: [x, z] }) => x < -8 && z > 5 && z < 12));
  }
});

test('a beveled hairpin does not place lots inside two legs closer than the setback', () => {
  const road = { kind: 'curve', vertices: [[0, 0, 0], [36, 0, 0], [9, 0, 6], [0, 0, 6]] };
  assert.equal(offsetCurve(road, -6).vertices.length, 5);
  assert.deepEqual(offsetCurves(road, -6), []);
  const outside = offsetCurves(road, 6);
  assert.equal(outside.length, 2);
  assertClearance(outside, road, 6);
  const { meshes } = copyAlongCurve({ curve: road }, { setbackM: 6, spacing: 8 });
  assert.ok(meshes.length >= 8);
  assert.ok(meshes.every(mesh => mesh.name.includes('-left-')));
  assert.equal(new Set(meshes.map(mesh => mesh.name)).size, meshes.length);
});

test('lot collisions are deterministic across rows and nudge along the curve to avoid the actual road mesh', t => {
  const overlap = buildingLots({ curve }, { spacing: 4, setbackM: 2 });
  assert.deepEqual(overlap.stats, { placed: 3, nudged: 0, rejected: 9 });
  assert.deepEqual(overlap.points.map(sample => sample.lot), ['left-1', 'left-3', 'left-5']);
  assert.deepEqual(overlap, buildingLots({ curve }, { spacing: 4, setbackM: 2 }));
  const road = { primitive: 'mesh', positions: [4, 0, -11, 8, 0, -11, 8, 0, -7, 4, 0, -7], indices: [0, 1, 2, 0, 2, 3] };
  const nudged = buildingLots({ curve, road }, { side: 'left', spacing: 12 });
  assert.deepEqual(nudged.stats, { placed: 2, nudged: 1, rejected: 0 });
  assert.deepEqual(nudged.points.map(sample => sample.position), [[0.75, groundTopM, -9], [18, groundTopM, -9]]);
  t.diagnostic(`Close rows: ${JSON.stringify(overlap.stats)}; road intrusion: ${JSON.stringify(nudged.stats)}`);
});

test('polygon collision tests honor concave notches and courtyard holes', () => {
  const check = lotCollision(undefined, curve, 0, 4);
  const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  assert.equal(check([box(0, 0, 10, 10), box(2, 2, 8, 8)]), true);
  assert.equal(check([box(3, 3, 5, 5)]), true);
  assert.equal(check([box(1, 3, 3, 4)]), false);
  assert.equal(check([[[12, 0], [18, 0], [18, 2], [14, 2], [14, 6], [12, 6]]]), true);
  assert.equal(check([box(15, 3, 17, 5)]), true);
  assert.equal(check([box(13, 4, 15, 5)]), false);
});

const copyToPoints = (inputs, props) => evaluateGeometry('geo:copy', inputs, props).geometry;

test('fixed-geometry copy accepts native point shapes and emits XYZ-degree transform descriptors', () => {
  const geometry = { primitive: 'box', args: [1, 2, 3] };
  const point = { position: [1, 2, 3], tangent: [0, 1, 1], scale: 2 };
  assert.deepEqual(copyToPoints({ geometry }, { points: [[4, 0, 0], point], orient: 'horizontal' }), {
    kind: 'merge', geometries: [
      { kind: 'transform', geometry, translate: [4, 0, 0], scale: [1, 1, 1] },
      { kind: 'transform', geometry, translate: [1, 2, 3], scale: [2, 2, 2], rotate: [0, -90, 0] },
    ],
  });
  const [full] = copyToPoints({ geometry, points: { points: [{ position: [0, 0, 0], tangent: [1, 1, 0] }] } }).geometries;
  assert.deepEqual(full.rotate.map(angle => Math.round(angle) || 0), [0, 0, 45]);
  const [none] = copyToPoints({ geometry, points: { samples: [point] } }, { orient: 'none' }).geometries;
  assert.equal(none.rotate, undefined);
  assert.deepEqual(copyToPoints({ geometry }, { points: [] }), { kind: 'merge', geometries: [] });
  assert.throws(() => copyToPoints({ points: [] }), /geometry must be a descriptor object/);
});

test('full copy orientation keeps the building layer upright for level tangents in every quadrant', () => {
  const shell = { primitive: 'extrude', footprint: [[0, 0], [1, 0], [0, 1]], base: 2, height: 3 };
  const tangents = [[1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 0]];
  const geometry = copyToPoints({ geometry: { kind: 'merge', geometries: [shell] },
    points: tangents.map(tangent => ({ position: [0, 4, 0], tangent })) });
  const meshes = copiedBuildingMeshes(geometry, 'lots', '#ffffff');
  assert.equal(meshes.length, tangents.length);
  for (const [i, { geometry: { footprint, base, height } }] of meshes.entries()) {
    const [x, , z] = tangents[i];
    assert.ok(Math.hypot(footprint[1][0] - x / Math.hypot(x, z), footprint[1][1] - z / Math.hypot(x, z)) < 1e-12);
    assert.equal(base, 6);
    assert.equal(height, 3);
  }
});

test('the building layer accepts single extrusions and warns once about unconvertible copies', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const shell = { primitive: 'extrude', footprint: [[0, 0], [1, 0], [0, 1]], base: 2, height: 3 };
  const copies = copyToPoints({ geometry: shell,
    points: [[2, 4, 8], { position: [0, 0, 0], tangent: [1, 1, 0] }, [9, 4, 8]] });
  const box = copyToPoints({ geometry: { primitive: 'box', args: [1, 1, 1] }, points: [[0, 0, 0]] });
  copies.geometries.splice(2, 0, ...box.geometries);
  const meshes = copiedBuildingMeshes(copies, 'lots', '#ffffff');
  assert.deepEqual(meshes.map(mesh => mesh.name), ['lots-1-1', 'lots-4-1']);
  assert.deepEqual(meshes[0].geometry, { ...shell, footprint: [[2, 8], [3, 8], [2, 9]], base: 6 });
  assert.deepEqual(warn.mock.calls.map(call => call.arguments), [
    ['Building copy layer lots: skipped 2 copies (1 not upright, 1 unsupported geometry)'],
  ]);
  const malformed = copyToPoints({ geometry: { primitive: 'mesh' }, points: [[0, 0, 0]] });
  assert.throws(() => copiedBuildingMeshes(malformed, 'lots', '#ffffff'), TypeError);
});


test('lot point attributes carry seeded plans, floors and projected placement without an embedded graph', () => {
  const { points, stats } = buildingLots({ curve }, { side: 'left', setbackM: 0, spacing: 12, seed: 42 });
  assert.equal(stats.placed, 2);
  for (const [index, { position, tangent, attributes }] of points.entries()) {
    assert.equal(attributes.seed, itemSeed(42, index));
    assert.notEqual(attributes.seed, itemSeed(0x10000002a, index));
    assert.equal(attributes.variantIndex, 0);
    assert.equal(attributes.floorPlan.method, 'footprint');
    assert.equal(attributes.baseElevation, position[1]);
    assert.deepEqual(tangent, [1, 0, 0]);
  }
});

test('district graph drapes the street and lane over hills and places both collision-free building rows', async t => {
  const config = await readJson(file('districts/city-builder.json'));
  const graph = await districtGraph('city-builder', config);
  graph.edges.push({ src: { node: 'lots', port: 'layer' }, dst: { node: 'district', port: 'layers' } });
  const baked = await executeDistrict(graph, {});
  assert.ok(!graph.nodes.some(node => node.type.startsWith('source:datasf')));
  const layers = baked.scenes.get('district');
  const { heightfield } = layers.find(layer => layer.id === 'terrain');
  const sampler = heightSampler(heightfield);
  const inverted = heightSampler({ ...heightfield, heights: heightfield.heights.map(height => -height) });
  const road = layers.find(layer => layer.id === 'road').meshes[0].geometry;
  assert.equal(road.primitive, 'mesh');
  for (let i = 0; i < road.positions.length; i += 3) {
    const [x, y, z] = road.positions.slice(i, i + 3);
    assert.ok(Math.abs(y - sampler.sample([x, z]) - 0.08) < 1e-8);
  }
  const centerline = layers.find(layer => layer.id === 'centerline');
  const lane = centerline.geometry;
  assert.equal(lane.primitive, 'curve');
  assert.deepEqual((await executeLayer(centerline.definition, { heightfield }, {})).geometry, lane);
  assert.ok(Math.max(...lane.vertices.map(p => p[1])) - Math.min(...lane.vertices.map(p => p[1])) > 20);
  for (const [x, y, z] of lane.vertices) assert.ok(Math.abs(y - sampler.sample([x, z]) - 0.23) < 1e-8);
  const buildings = layers.find(layer => layer.id === 'buildings').meshes;
  const { points, stats } = layers.find(layer => layer.id === 'lots');
  assert.ok(stats.placed >= 85);
  assert.deepEqual(stats, { placed: 97, nudged: 0, rejected: 0 });
  t.diagnostic(`City builder: ${JSON.stringify(stats)}`);
  assert.equal(buildings.length, points.length);
  for (const side of ['left', 'right']) {
    assert.ok(points.filter(sample => sample.lot.startsWith(`${side}-`)).length >= 35);
  }
  const check = lotCollision(road, { kind: 'curve', vertices: lane.vertices }, 2.6, 8);
  const towers = buildings.filter(({ geometry }) => geometry.height >= 8 * 2.65);
  assert.ok(towers.length > 0 && towers.length < buildings.length / 4);
  for (const [i, { geometry }] of buildings.entries()) {
    const { floorCount, floorHeightM, baseElevation } = points[i].attributes;
    assert.equal(geometry.height, floorCount * floorHeightM);
    assert.equal(geometry.base, baseElevation);
    assert.equal(check([geometry.footprint]), true);
    assert.ok(Math.abs(geometry.base - sampler.footprintBase(geometry.footprint)) < 1e-8);
    assert.ok(geometry.base + geometry.height > -inverted.footprintBase(geometry.footprint));
  }

  graph.nodes.push({ name: 'left-edge', type: 'geo:offset', props: [
    { name: 'curve', value: curve }, { name: 'distance', value: 9 }, { name: 'miterLimit', value: 4 },
  ] });
  graph.edges.push(
    { src: { node: 'left-edge', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
    { src: { node: 'left-edge', port: 'curve' }, dst: { node: 'lots', port: 'curve' } },
  );
  graph.edges = graph.edges.filter(edge => !(edge.src.node === 'centerline' && edge.dst.node === 'lots'));
  const offsetLayers = (await executeDistrict(graph, {})).scenes.get('district');
  const edge = offsetLayers.find(layer => layer.id === 'left-edge');
  assert.deepEqual(edge.curve.vertices, [[0, 2, -9], [12, 8, -9], [24, 3, -9]]);
  assert.deepEqual(edge.geometry, edge.meshes[0].geometry);
});
