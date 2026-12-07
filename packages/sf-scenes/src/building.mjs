import { GRAPH_INPUT, GRAPH_OUTPUT, GRAPH_PROP, SUBNET, subnetToDefinition } from '@fbp/spec';
import { buildingOutline } from './building-outline.mjs';
import { footprintWalls, geometryBounds, openRing, ringArea, surfaceMesh } from './meshes.mjs';
import { evaluateGeometry } from './native-geometry.mjs';
import { groundTopM } from './surface.mjs';

const defaults = { floorCount: 1, floorHeightM: 3, floorPlan: { method: 'footprint' }, baseY: groundTopM,
  color: '#c8b8a5', instanceId: 'building' };
const positive = value => Number.isFinite(value) && value > 0;
const method = name => ({ const: name });
const dimension = { type: 'number', exclusiveMinimum: 0 };
const size = { widthM: dimension, depthM: dimension };
const planSchema = { oneOf: [
  { properties: { method: method('footprint'), rings: { type: 'array' } }, required: ['method'] },
  { properties: { method: method('rectangle'), ...size }, required: ['method', 'widthM', 'depthM'] },
  { properties: { method: method('l-shape'), ...size, notchWidthM: dimension, notchDepthM: dimension,
    corner: { enum: ['ne', 'nw', 'se', 'sw'] } }, required: ['method', 'widthM', 'depthM', 'notchWidthM', 'notchDepthM'] },
  { properties: { method: method('courtyard'), ...size, insetM: dimension },
    required: ['method', 'widthM', 'depthM', 'insetM'] },
  { properties: { method: method('l-system'), axiom: { type: 'string' }, rules: { type: 'object' },
    iterations: { type: 'integer', minimum: 0 }, angleDeg: { type: 'number' }, seed: { type: 'integer' }, stepM: dimension },
    required: ['method', 'axiom'] },
] };
const parameters = {
  floorCount: { dataType: 'integer', label: 'Number of floors', schema: { minimum: 1 } },
  floorHeightM: { dataType: 'number', label: 'Floor height (m)', schema: dimension },
  floorPlan: { dataType: 'object', label: 'Floor plan', schema: planSchema },
  baseY: { dataType: 'number', label: 'Base elevation (m)' },
  color: { dataType: 'string', label: 'Shell color' },
  origin: { dataType: 'array' },
  bbox: { dataType: 'array' },
  instanceId: { dataType: 'string' },
};
const context = 'sf-map';
export const buildingType = 'gen:building';
const inputs = [{ name: 'footprint', type: 'array', optional: true }, { name: 'baseElevation', type: 'number', optional: true }];
const outputs = [{ name: 'layer', type: 'map-layer' }, { name: 'footprint', type: 'array' }, { name: 'floorHeights', type: 'array' }];
const hostType = 'map:building-shell';
const node = (name, type, values) => ({ name, type, props: Object.entries(values)
  .filter(([, value]) => value !== undefined).map(([name, value]) => ({ name, value })) });
const edge = (from, output, to, input) => ({ src: { node: from, port: output }, dst: { node: to, port: input } });

function definition(settings = {}) {
  const nodes = [
    ...inputs.map(({ name, type, optional }) => node(`in-${name}`, GRAPH_INPUT, { portName: name, dataType: type, optional })),
    ...Object.entries(parameters).map(([name, meta]) => node(`prop-${name}`, GRAPH_PROP,
      { propName: name, ...meta, default: settings[name] ?? defaults[name] })),
    node('shell', hostType, Object.fromEntries(Object.keys(parameters).map(name => [name, { ref: `./prop-${name}` }]))),
    ...outputs.map(({ name, type }) => node(`out-${name}`, GRAPH_OUTPUT, { portName: name, dataType: type })),
  ];
  return subnetToDefinition({ name: 'building', type: SUBNET, nodes, edges: [
    ...inputs.map(({ name }) => edge(`in-${name}`, 'value', 'shell', name)),
    ...outputs.map(({ name }) => edge('shell', name, `out-${name}`, 'value')),
  ] }, { context, category: 'gen', name: 'building' });
}

export const buildingDefinition = definition();

function rectangle(w, d) {
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
}

function floorRings(plan, footprint) {
  if (plan?.method === 'footprint') return footprint ?? plan.rings;
  if (plan?.method === 'l-system') return [buildingOutline(plan)];
  const { method, widthM: w, depthM: d, insetM: inset, notchWidthM: nw, notchDepthM: nd, corner = 'ne' } = plan ?? {};
  if (!['rectangle', 'courtyard', 'l-shape'].includes(method)) throw new Error(`Unknown building floor plan: ${method}`);
  if (!positive(w) || !positive(d)) throw new Error('Building widthM and depthM must be positive');
  if (method === 'rectangle') return [rectangle(w, d)];
  if (method === 'courtyard') {
    if (!positive(inset) || 2 * inset >= Math.min(w, d)) throw new Error('Building courtyard insetM must leave an open courtyard');
    return [rectangle(w, d), rectangle(w - 2 * inset, d - 2 * inset).reverse()];
  }
  if (!positive(nw) || !positive(nd) || nw >= w || nd >= d || !['ne', 'nw', 'se', 'sw'].includes(corner)) {
    throw new Error('Building L-shape requires a valid corner and notch dimensions smaller than the floor plan');
  }
  const x = w / 2, z = d / 2;
  const east = corner[1] === 'e' ? 1 : -1, north = corner[0] === 'n' ? 1 : -1;
  return [[[x - nw, -z], [x - nw, -z + nd], [x, -z + nd], [x, z], [-x, z], [-x, -z]]
    .map(([x, z]) => [x * east, z * north])];
}

export function evaluateBuildingStack(inputs, props) {
  return evaluateGeometry('geo:stack', inputs, props);
}

export function buildBuilding({ footprint, baseElevation } = {}, settings = {}) {
  const { floorCount, floorHeightM, floorPlan, baseY, color, instanceId } = { ...defaults, ...settings };
  const base = baseElevation === undefined ? baseY : baseElevation;
  const height = floorCount * floorHeightM;
  if (!Number.isSafeInteger(floorCount) || floorCount < 1) throw new Error('Building floorCount must be a positive integer');
  if (!positive(floorHeightM) || !Number.isFinite(base) || !Number.isFinite(base + height)) {
    throw new Error('Building requires a positive floorHeightM and finite elevations');
  }
  if (!/^#[0-9a-f]{6}$/i.test(color) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(instanceId)) {
    throw new Error('Invalid building shell color or instance ID');
  }
  const rings = floorRings(floorPlan, footprint);
  if (!Array.isArray(rings) || !rings.length) throw new Error('Building footprint requires at least one local ring');
  const plan = rings.map(ring => {
    if (!Array.isArray(ring) || !ring.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
      throw new Error('Building footprint points must be finite [x, z] pairs');
    }
    const points = openRing(ring);
    const area = ringArea(points);
    if (points.length < 3 || !Number.isFinite(area) || Math.abs(area) <= 1e-9) {
      throw new Error('Building footprint ring must enclose an area');
    }
    return points;
  });
  const shell = { primitive: 'extrude', footprint: plan[0], height, base };
  const foundation = { rings: plan, base };
  const mesh = (suffix, geometry) => {
    const boundsMeters = geometryBounds(geometry);
    const [x, y, z] = boundsMeters.min.map((min, i) => min / 2 + boundsMeters.max[i] / 2);
    return { name: `${instanceId}--${suffix}`, geometry, color, center: [x, z], centerY: y, boundsMeters, foundation };
  };
  const meshes = plan.length === 1 ? [mesh('facade', shell)]
    : [mesh('facade', footprintWalls(plan, base, height)), mesh('roof', surfaceMesh(plan, base + height))];
  const { geometry: stack } = evaluateBuildingStack({ footprint: plan[0], base },
    { storeys: Array(floorCount).fill({ height: floorHeightM }) });
  const floorHeights = stack.storeys.map(floor => floor.base);
  return { meshes, footprint: plan, floorHeights };
}

export const buildingHost = { context, category: 'map', name: 'building-shell', inputs, outputs,
  props: Object.keys(parameters).map(name => ({ name })),
  impl(inputs, settings) {
    const { meshes, footprint, floorHeights } = buildBuilding(inputs, settings);
    const floorPlan = settings.floorPlan.method === 'footprint' ? { method: 'footprint', rings: footprint } : settings.floorPlan;
    return { layer: { id: settings.instanceId, meshes, sources: [],
      definition: definition({ ...settings, floorPlan, baseY: floorHeights[0] }) }, footprint, floorHeights };
  },
};
