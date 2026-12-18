import { BUILTIN_CONTEXTS } from '@constructive-3d/core';

const geoNodes = new Map(BUILTIN_CONTEXTS.find(({ name }) => name === 'geo').nodeTypes.map(node => [node.type, node]));

/**
 * Evaluates a built-in Constructive3D geo node in-process, so generators that need a
 * node's output to keep building (an L-system outline, a stack's storeys) use
 * the same code the scene's own `geo:*` nodes run.
 */
export function evaluateGeoNode(type, props, { path = `/geo/${type.slice(4)}`, inputs = {} } = {}) {
  const node = geoNodes.get(type);
  if (!node) throw new Error(`@constructive-3d/core does not provide ${type}`);
  const defaults = Object.fromEntries((node.props ?? []).filter(prop => 'default' in prop).map(prop => [prop.name, prop.default]));
  return node.evaluate({ path, props: { ...defaults, ...props }, inputs });
}
