import { TileBuilders } from '@constructive-3d/tiles/builders.js';
import { sourceRequest, sources } from './sources.mjs';
import registrations, { districtTileType, neighborhoodTileType } from './tile-builders.mjs';

export const tileBuilders = new TileBuilders(registrations);
const props = node => Object.fromEntries((node.props ?? []).map(({ name, value }) => [name, value]));
// Context fetched past a cell's edge for a secondary input: street fronts for buildings, height districts under edge buildings.
const auxiliaryMargins = { 'gen:buildings': { streets: 35 }, 'geo:height-headroom': { limits: 60 } };
const isData = ({ type }) => type === 'source:datasf' || type === 'source:datasf-live';

function sourceCommands(id, { dataset, bbox, where }, [lon, lat], marginMeters) {
  const { requestUrl: url, publisher, license } = sourceRequest(dataset, { where, tiles: true });
  const { id: idField, geometry, pointColumns, maxFeaturesPerTile } = sources[dataset];
  return [
    `add /geo/${id}-tiles geo:tileSource`,
    `set config ${JSON.stringify({ kind: 'socrata', url, bounds: bbox, origin: { lon, lat, elevation: 0 },
      minZoom: 12, maxZoom: 17, idField, geomField: pointColumns ? 'location' : geometry,
      ...(maxFeaturesPerTile && { maxFeatures: maxFeaturesPerTile }),
      ...(marginMeters && { marginMeters }),
      attribution: `${publisher} (${license.id})` })}`,
  ];
}

export function neighborhoodTileCommands({ bbox, origin, style, terrain }) {
  return [
    ...sourceCommands('neighborhoods', { dataset: 'analysis-neighborhoods', bbox }, origin),
    `add /geo/neighborhoods ${neighborhoodTileType}`,
    `set settings ${JSON.stringify({ style, terrain })}`,
    'connect /geo/neighborhoods-tiles/source /geo/neighborhoods/source',
  ];
}

export function districtTileCommands(graph, target, origin, terrain) {
  const nodes = new Map(graph.nodes.map(node => [node.name, node]));
  const incoming = name => graph.edges.filter(({ dst }) => dst.node === name);
  const groups = new Map();
  const composed = new Set();
  const datasets = new Set();
  function collect(name, names) {
    if (names.has(name)) return;
    names.add(name);
    for (const { src } of incoming(name)) collect(src.node, names);
  }
  function visit(name) {
    if (composed.has(name)) return;
    composed.add(name);
    for (const { src: { node } } of incoming(name)) {
      if (nodes.get(node).type === 'scene:compose') {
        visit(node);
        continue;
      }
      const names = new Set();
      collect(node, names);
      const data = [...names].map(name => nodes.get(name)).filter(isData);
      data.forEach(node => datasets.add(props(node).dataset));
      if (!data.length || data.some(node => sources[props(node).dataset].snapshot)) continue;
      if (data.length > 2) throw new Error(`Tile layer ${node} needs more than two DataSF sources`);
      const key = JSON.stringify(data.map(({ name }) => name));
      const group = groups.get(key) ?? { id: node, data, names: new Set(), roots: [] };
      names.forEach(name => group.names.add(name));
      group.roots.push(node);
      groups.set(key, group);
    }
  }
  visit(target);
  for (const { name, type } of graph.nodes) if (type === 'scene:live') visit(name);
  const commands = [...groups.values()].flatMap(({ id, data, names, roots }) => {
    const tileTarget = 'tile-layers';
    const subgraph = {
      name: graph.name, context: graph.context, definitions: graph.definitions,
      nodes: [...graph.nodes.filter(node => names.has(node.name)), { name: tileTarget, type: 'scene:compose', props: [] }],
      edges: [...graph.edges.filter(({ dst }) => names.has(dst.node)), ...roots.map(node => ({
        src: { node, port: 'layer' }, dst: { node: tileTarget, port: 'layers' },
      }))],
    };
    const primary = props(data[0]), secondary = data[1] && props(data[1]);
    const frontageMargin = secondary ? Math.max(secondary.marginMeters ?? 0, ...subgraph.edges.filter(({ src }) => src.node === data[1].name)
      .map(({ dst }) => auxiliaryMargins[nodes.get(dst.node).type]?.[dst.port] ?? 0)) || undefined : undefined;
    const path = `stream-${id}`;
    return [
      ...sourceCommands(path, primary, origin),
      ...(secondary ? sourceCommands(`${path}-auxiliary`, secondary, origin, frontageMargin) : []),
      `add /geo/${path} ${districtTileType}`,
      `set settings ${JSON.stringify({ subgraph, target: tileTarget, primary, secondary, terrain })}`,
      `connect /geo/${path}-tiles/source /geo/${path}/source`,
      ...(secondary ? [`connect /geo/${path}-auxiliary-tiles/source /geo/${path}/auxiliary`] : []),
    ];
  });
  return { commands, datasets };
}
