import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from '@fbp/evaluator';
import { definitionType, GRAPH_INPUT, paramsSchema } from '@fbp/spec';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { buildingOutlineProps, evaluateBuildingOutline } from '../src/building-outline.mjs';
import { buildBuilding, buildingDefinition, buildingHost, buildingType, evaluateBuildingStack } from '../src/building.mjs';
import { executeDistrict, executeLayer } from '../src/map-graph.mjs';
import { moduleDefinition, serializeModule } from '../src/map-module.mjs';
import { ringArea } from '../src/meshes.mjs';
import { serializeObjects } from '../src/c3d.mjs';

const node = (name, type, values) => ({ name, type, props: Object.entries(values).map(([name, value]) => ({ name, value })) });
const edge = (from, port, to, input) => ({ src: { node: from, port }, dst: { node: to, port: input } });
const footprint = [[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]]];
const rectangle = { method: 'rectangle', widthM: 8, depthM: 6 };

test('the named building subnet promotes its settings and exposes a wired plan and floor heights', async () => {
  assert.equal(definitionType(buildingDefinition), buildingType);
  const schema = paramsSchema(buildingDefinition.props).properties;
  assert.equal(schema.floorCount.type, 'integer');
  assert.equal(schema.floorHeightM.default, 3);
  assert.deepEqual(schema.floorPlan.default, { method: 'footprint' });
  const graph = {
    context: 'sf-map', definitions: [buildingDefinition],
    nodes: [
      node('plan', GRAPH_INPUT, { portName: 'plan' }),
      node('terrain', GRAPH_INPUT, { portName: 'terrain' }),
      node('house', buildingType, { floorCount: 3, floorHeightM: 2.5, baseY: 99 }),
    ],
    edges: [edge('plan', 'value', 'house', 'footprint'), edge('terrain', 'value', 'house', 'baseElevation')],
  };
  const output = outputPort => evaluate(graph, { definitions: [buildingHost], outputNode: 'house', outputPort,
    inputs: { plan: footprint, terrain: 0 } });
  const [plan, heights, layer] = await Promise.all(['footprint', 'floorHeights', 'layer'].map(output));
  assert.deepEqual(plan, [footprint[0].slice(0, -1)]);
  assert.deepEqual(heights, [0, 2.5, 5]);
  assert.equal(layer.meshes.length, 1);
  assert.deepEqual(layer.meshes[0].geometry, { primitive: 'extrude', footprint: plan[0], height: 7.5, base: 0 });
});

test('district graphs resolve distinct building instances and round-trip them as Constructive3D modules', async () => {
  const origin = [-122.417547, 37.779488];
  const graph = { context: 'sf-map',
    nodes: [
      node('house', buildingType, { floorPlan: rectangle, floorCount: 2, baseY: 14, origin }),
      node('tower', buildingType, { footprint, floorCount: 60, baseY: 14, origin }),
      node('district', 'scene:compose', {}),
    ],
    edges: [edge('house', 'layer', 'district', 'layers'), edge('tower', 'layer', 'district', 'layers')],
  };
  const { scenes } = await executeDistrict(graph, {});
  const layers = scenes.get('district');
  assert.deepEqual(layers.map(({ id }) => id), ['house', 'tower']);
  for (const { id, meshes, definition } of layers) {
    const { contents } = serializeModule('sf', id, meshes, definition, {}, {});
    const rebuilt = await executeLayer(moduleDefinition(contents), {}, {});
    assert.deepEqual(rebuilt.meshes, meshes);
    assert.equal(meshes.length, 1);
    assert.equal(meshes[0].name, `${id}--facade`);
    const compiled = compileScene({ path: 'building.c3d', text: serializeObjects(meshes, {}) });
    assert.equal(compiled.diagnostics, undefined);
    const frame = evaluateFrame(compiled.value, 0);
    assert.equal(frame.diagnostics, undefined);
    assert.deepEqual(frame.value.objects.find(object => object.path === `/obj/${id}--facade`).proceduralGeometry,
      meshes[0].geometry);
  }
  assert.equal(layers[1].meshes[0].geometry.height, 180);
});

test('a copied building with a stale instance ID keeps its own district module identity', async () => {
  const origin = [-122.417547, 37.779488];
  const settings = { instanceId: 'house', floorPlan: rectangle, origin };
  const graph = { context: 'sf-map',
    nodes: [
      node('house', buildingType, { ...settings, floorCount: 2 }),
      node('house-copy', buildingType, { ...settings, floorCount: 3 }),
      node('district', 'scene:compose', {}),
    ],
    edges: [edge('house', 'layer', 'district', 'layers'), edge('house-copy', 'layer', 'district', 'layers')],
  };
  const { scenes } = await executeDistrict(graph, {});
  assert.deepEqual(scenes.get('district').map(({ id, meshes: [mesh] }) => [id, mesh.name, mesh.geometry.height]), [
    ['house', 'house--facade', 6], ['house-copy', 'house-copy--facade', 9],
  ]);
});

test('parametric plans preserve their dimensions, concave notch, and open courtyard', () => {
  assert.deepEqual(buildBuilding({}, { floorPlan: rectangle }).footprint[0], [[-4, -3], [4, -3], [4, 3], [-4, 3]]);
  const lShape = { ...rectangle, method: 'l-shape', notchWidthM: 3, notchDepthM: 2 };
  for (const [corner, point] of [['ne', [4, -3]], ['nw', [-4, -3]], ['se', [4, 3]], ['sw', [-4, 3]]]) {
    const { footprint: [ring] } = buildBuilding({}, { floorPlan: { ...lShape, corner } });
    assert.equal(Math.abs(ringArea(ring)), 42);
    assert.ok(!ring.some(([x, z]) => x === point[0] && z === point[1]));
  }
  const result = buildBuilding({ baseElevation: -2 }, { floorPlan: { ...rectangle, method: 'courtyard', insetM: 1 }, floorCount: 2 });
  assert.deepEqual(result.floorHeights, [-2, 1]);
  assert.deepEqual(result.footprint.map(ringArea), [48, -24]);
  const [facade, roof] = result.meshes;
  assert.deepEqual(facade.boundsMeters, { min: [-4, -2, -3], max: [4, 4, 3] });
  const { positions, indices } = roof.geometry;
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    area += Math.abs(ringArea(indices.slice(i, i + 3).map(index => [positions[index * 3], positions[index * 3 + 2]])));
  }
  assert.equal(area, 24);
});

test('seeded L-system alternatives generate repeatable closed footprints', () => {
  const floorPlan = { method: 'l-system', axiom: 'A', rules: { A: ['FF+FF+FF+FF', 'FFF+FF+FFF+FF'] },
    iterations: 1, angleDeg: 90, seed: 0, stepM: 2 };
  const plan = settings => buildBuilding({}, { floorPlan: { ...floorPlan, ...settings } }).footprint[0];
  assert.deepEqual(plan(), plan());
  assert.equal(ringArea(plan()), 16);
  assert.equal(ringArea(plan({ seed: 1000 })), 24);
  assert.throws(() => plan({ axiom: 'F+F+F' }), /closed simple ring/);
  assert.throws(() => plan({ axiom: 'FF+FF+FF+FF+FF+FF+FF+FF' }), /closed simple ring/);
  assert.throws(() => plan({ axiom: 'F', rules: { F: 'FF' }, iterations: 14 }), /symbol budget/);
});

test('rounding a scaled L-system closure does not leave a duplicate footprint vertex', () => {
  const floorPlan = { method: 'l-system', axiom: 'F+F+F+F+F+F+F', angleDeg: 51.42857143, stepM: 10 };
  const { footprint: [ring], meshes: [shell] } = buildBuilding({}, { floorPlan });
  assert.equal(ring.length, 7);
  assert.deepEqual(ring.slice(0, 2), [[0, 0], [10, 0]]);
  assert.notDeepEqual(ring[0], ring.at(-1));
  assert.deepEqual(shell.geometry.footprint, ring);
});

test('invalid building dimensions, elevations, and footprint fail before serialization', () => {
  assert.throws(() => buildBuilding(), /requires at least one local ring/);
  assert.throws(() => buildBuilding({ footprint: [[[0, 0], [1, 1], [2, 2]]] }), /enclose an area/);
  assert.throws(() => buildBuilding({}, { floorPlan: rectangle, floorCount: 1.5 }), /floorCount/);
  assert.throws(() => buildBuilding({ baseElevation: Infinity }, { floorPlan: rectangle }), /finite elevations/);
  assert.throws(() => buildBuilding({}, { floorPlan: { ...rectangle, method: 'courtyard', insetM: 3 } }), /courtyard insetM/);
});

test('the building L-system adapter uses Constructive3D props and exposes curve, polygon, and footprint outputs', () => {
  const props = buildingOutlineProps({ axiom: 'A', rules: { A: 'F+F+F+F' },
    iterations: 1, angleDeg: 90, seed: 42, stepM: 2 });
  assert.deepEqual(props, { axiom: '{.F.+F.+F.+F.}', rules: [], generations: 0, angle: -90, step: 2, seed: 42 });
  const result = evaluateBuildingOutline(props);
  const expected = [[0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2], [0, 0, 0]];
  const round = points => points.map(point => point.map(value => Number(value.toFixed(8)) || 0));
  assert.equal(result.polygons[0].primitive, 'curve');
  assert.equal(result.polylines[0].primitive, 'curve');
  assert.deepEqual(round(result.polygons[0].vertices), expected);
  assert.deepEqual(round(result.polylines[0].vertices), expected);
  assert.deepEqual(round(result.footprint), [[0, 0], [2, 0], [2, 2], [0, 2]]);
  assert.deepEqual(result.geometry, { kind: 'merge', geometries: [result.polygons[0], result.polylines[0]] });
});

test('the building stack uses Constructive3D wired footprint and base and returns resolved storeys', () => {
  const ring = footprint[0].slice(0, -1);
  const result = evaluateBuildingStack({ footprint: ring, base: 0 }, {
    footprint: [], base: 10, storeys: [{ height: 2.5 }, { height: 3, material: 'builtin:brick' }], roof: 'builtin:concrete',
  });
  assert.deepEqual(result, { geometry: { primitive: 'stack', storeys: [
    { footprint: ring, base: 0, height: 2.5 },
    { footprint: ring, base: 2.5, height: 3, material: 'builtin:brick' },
  ], roof: 'builtin:concrete' } });
  assert.equal(result.geometry.storeys[0].footprint, result.geometry.storeys[1].footprint);
});
