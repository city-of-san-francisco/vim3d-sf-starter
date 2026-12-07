import { createHash } from 'node:crypto';
import { definitionHash } from './map-graph.mjs';
import { serializeObjects } from './vim3d.mjs';

const marker = '# FBP ';
const digest = text => createHash('sha256').update(text).digest('hex');

export function serializeModule(district, id, meshes, definition, materials, sources) {
  const root = `sf-${district}--${id}`;
  const macro = root.replaceAll('-', '_');
  const body = `define ${macro} ASSET_ROOT\n${serializeObjects(meshes, materials, { root, assetRoot: '$ASSET_ROOT' })}end\n`;
  const hash = definitionHash(definition);
  const contentHash = digest(body);
  const { origin, bbox } = Object.fromEntries(definition.props.map(prop => [prop.name, prop.default]));
  const metadata = {
    district, id, root: `/obj/${root}`, macro, hash, contentHash, definition,
    frame: { crs: 'EPSG:4326', origin, bbox, unit: 'metre', axes: { east: '+X', up: '+Y', north: '-Z' } },
    sources,
    objects: meshes.map(({ name, feature, material, roofMaterial }) => ({ name, feature, material, roofMaterial })),
  };
  return {
    metadata,
    contents: `${marker}${JSON.stringify({ definition, hash, contentHash })}\n${body}`,
  };
}

export function moduleDefinition(contents) {
  const newline = contents.indexOf('\n');
  if (newline < 0 || !contents.startsWith(marker)) throw new Error('Missing map module FBP definition');
  const { definition, hash, contentHash } = JSON.parse(contents.slice(marker.length, newline));
  if (hash !== definitionHash(definition) || contentHash !== digest(contents.slice(newline + 1))) {
    throw new Error('Map module hash mismatch');
  }
  return definition;
}
