import { createContextRegistry } from '@constructive-3d/core';

const nativeGeometry = new Map(createContextRegistry().get('geo').nodeTypes.map(def => [def.type, def]));

export function evaluateGeometry(type, inputs = {}, props = {}) {
  const definition = nativeGeometry.get(type);
  const defaults = Object.fromEntries(definition.props.filter(prop => prop.default !== undefined)
    .map(prop => [prop.name, prop.default]));
  return definition.evaluate({ path: `/geo/${type.slice(4)}`, inputs,
    props: { ...defaults, ...Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined)) } });
}
