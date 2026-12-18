import { evaluate } from '@fbp/evaluator';
import { GRAPH_INPUT, GRAPH_OUTPUT, GRAPH_PROP, SUBNET, definitionType, hashOf, parseType, subnetToDefinition } from '@fbp/spec';
import { BAY_WHEELS_SOURCE, loadGbfsStations } from '@sf-starter/bikeshare';
import { applyTerrainEdits } from '@constructive-3d/core';
import { architectureLayers } from './arch/nodes.mjs';
import { alamoLayers } from './alamo-ps2.mjs';
import { bikeshareLayers } from './bikeshare/nodes.mjs';
import { characterLayers } from './characters/nodes.mjs';
import { floodLayers } from './flood/nodes.mjs';
import { vehicleLayers } from './vehicles/nodes.mjs';
import { zoningLayers } from './zoning/nodes.mjs';
import { bridgeApproaches } from './bridge-approaches.mjs';
import { bridgeModel } from './bridges.mjs';
import { buildingDefinition, buildingHost, buildingType } from './building.mjs';
import { createDemLoader } from './dem.mjs';
import { embarcaderoPlazaMeshes } from './embarcadero-plaza.mjs';
import { extent, localProjection } from './geometry.mjs';
import { landmarkModels } from './landmarks.mjs';
import { buildLayers } from './layers.mjs';
import { evaluateGeometry } from './native-geometry.mjs';
import { buildCanopy, buildGroundCover, buildParcels, buildRibbons, buildShoreline, buildTreeWells, buildTrees, buildWater } from './map-features.mjs';
import { buildGreenBikeways, buildSidewalks, buildTrafficIslands } from './civic-streetscape.mjs';
import { civicMonuments } from './civic-monuments.mjs';
import { buildPipelineColumns, build311Markers } from './civic-pulse.mjs';
import { build311Clusters } from './sf-311-pulse.mjs';
import { buildPermitColumns, buildAffordableColumns } from './permits/nodes.mjs';
import { buildSafetyMarkers } from './public-safety-pulse.mjs';
import { corridorHealthLayers } from './corridor-health/nodes.mjs';
import { buildMarketStreetlights } from './market-streetlights.mjs';
import { buildPlayground } from './playground.mjs';
import { plazaFurniture, plazaSteps, plazaSurfaces } from './plaza.mjs';
import { groundCoverFeatures } from './ground-cover.mjs';
import { plantingFeatures } from './planting-rows.mjs';
import { loadDataSf, sources } from './sources.mjs';
import { buildInventoryTrees, buildNeighborhoodGuides } from './street-tree-canopy.mjs';
import { sutroTowerMeshes } from './sutro-tower.mjs';
import { placeTerrainLayers } from './terrain-preview.mjs';
import { streetSegments } from './victorian.mjs';

const context = 'sf-map';
const props = values => Object.entries(values).filter(([, value]) => value !== undefined)
  .map(([name, value]) => ({ name, value }));
const node = (name, type, values = {}) => ({ name, type, props: props(values) });
const edge = (from, output, to, input) => ({ src: { node: from, port: output }, dst: { node: to, port: input } });
const input = (name, type, optional) => ({ name, type, ...(optional && { optional }) });
const layerPort = input('layer', 'map-layer');
const datasetPort = input('dataset', 'geojson');

export function mapFrame({ origin, bbox: [west, south, east, north] }) {
  const projection = localProjection(origin);
  const bounds = extent([[west, south], [west, north], [east, south], [east, north]].map(projection.eastNorth));
  return { projection, bounds };
}

function makeMeshes(settings, layers, materials, options, variants) {
  const { projection, bounds } = mapFrame(settings);
  return buildLayers(settings, projection, bounds, layers, materials, variants, options);
}

const layerTypes = { streets: 'geo:roads', parks: 'geo:parks', buildings: 'geo:buildings' };
const configuredLayers = { ...layerTypes, 'canopy-inventory': 'geo:inventory-trees', neighborhoods: 'geo:neighborhood-guides' };
const regularLayers = Object.fromEntries(Object.values(layerTypes).map(type => [type, {
  inputs: [datasetPort, ...(type === 'geo:buildings' ? [{ ...input('highlights', 'geojson', true), multi: true }] : [])],
  render({ dataset, highlights }, settings, materials) {
    if (!dataset) throw new Error(`${type} requires a dataset input`);
    if (type === 'geo:roads' && settings.options?.ribbons) {
      return { meshes: buildRibbons(dataset, { ...mapFrame(settings), origin: settings.origin }, settings.options, materials),
        sources: [dataset.id] };
    }
    const layers = [];
    const highlightOptions = [settings.highlightOptions].flat();
    for (const [index, highlight] of (highlights ? [highlights].flat() : []).entries()) {
      layers.push({ ...highlight, layer: { ...highlightOptions[index], source: highlight.id } });
    }
    layers.push({ ...dataset, layer: { ...settings.options, source: dataset.id } });
    return {
      meshes: makeMeshes(settings, layers, materials, { ground: false, excludeLandmarks: settings.excludeLandmarks }),
      sources: [...new Set(layers.map(entry => entry.layer.source))],
    };
  },
}]));

const layerBuilders = {
  ...architectureLayers,
  ...alamoLayers,
  ...bikeshareLayers,
  ...characterLayers,
  ...floodLayers,
  ...vehicleLayers,
  ...zoningLayers,
  ...corridorHealthLayers,
  ...Object.fromEntries(Object.entries({
    'geo:plaza-surfaces': plazaSurfaces, 'geo:plaza-steps': plazaSteps, 'geo:plaza-furniture': plazaFurniture,
    'geo:plaza-playground': buildPlayground, 'geo:civic-monuments': civicMonuments,
  }).map(([type, build]) => [type, {
    inputs: [],
    render: (_, { origin, options }) => ({ meshes: build(origin, options), sources: [] }),
  }])),
  'geo:ground': {
    inputs: [],
    render(_, settings, materials) {
      return { meshes: makeMeshes(settings, [], materials, { groundElevationM: settings.options?.elevationM }), sources: [] };
    },
  },
  ...regularLayers,
  ...Object.fromEntries(Object.entries({
    'geo:trees': buildTrees, 'geo:parcels': buildParcels, 'geo:canopy': buildCanopy, 'geo:water': buildWater,
    'geo:shoreline': buildShoreline, 'geo:ground-cover': buildGroundCover, 'geo:tree-wells': buildTreeWells,
    'geo:sidewalks': buildSidewalks, 'geo:green-bikeways': buildGreenBikeways,
    'geo:traffic-islands': buildTrafficIslands, 'geo:market-streetlights': buildMarketStreetlights,
    'geo:inventory-trees': buildInventoryTrees, 'geo:neighborhood-guides': buildNeighborhoodGuides,
  }).map(([type, build]) => [type, {
    inputs: [datasetPort, ...(type === 'geo:sidewalks' ? [input('streets', 'geojson')] : [])],
    render({ dataset, streets }, settings) {
      if (!dataset) throw new Error(`${type} requires a dataset input`);
      return { meshes: build(dataset, { ...mapFrame(settings), origin: settings.origin }, settings.options ?? {}, streets),
        sources: [dataset.id, ...(streets ? [streets.id] : [])] };
    },
  }])),
  ...Object.fromEntries(Object.entries({
    'geo:pipeline-columns': buildPipelineColumns, 'geo:311-markers': build311Markers, 'geo:311-clusters': build311Clusters,
    'geo:permit-columns': buildPermitColumns, 'geo:affordable-columns': buildAffordableColumns,
  }).map(([type, build]) => [type, {
    inputs: [datasetPort, input('buildings', 'map-layer')],
    render({ dataset, buildings }, settings) {
      return { meshes: build(dataset, mapFrame(settings), buildings), sources: [dataset.id] };
    },
  }])),
  'geo:safety-markers': {
    inputs: [input('fire', 'geojson'), input('police', 'geojson'), input('buildings', 'map-layer')],
    render({ fire, police, buildings }, settings) {
      return { meshes: buildSafetyMarkers(fire, police, mapFrame(settings), buildings), sources: [fire.id, police.id] };
    },
  },
  'gen:buildings': {
    inputs: [datasetPort, input('streets', 'geojson', true)],
    render({ dataset, streets }, settings, materials) {
      const { style = 'simple', options } = settings;
      if (style !== 'simple' && style !== 'victorian') throw new Error(`Unknown building generator style: ${style}`);
      const segments = style === 'victorian' && streets ? streetSegments(streets.features, mapFrame(settings).projection) : [];
      const layer = { ...options, kind: 'buildings', proceduralStyle: style, streetSegments: segments };
      const result = regularLayers['geo:buildings'].render({ dataset }, { ...settings, options: layer }, materials);
      if (style === 'victorian' && streets) result.sources.push(streets.id);
      return result;
    },
  },
  'gen:bridge': {
    inputs: [],
    render(_, { origin, options }) {
      return { ...bridgeModel(origin, options), sources: [] };
    },
  },
  'gen:bridge-approaches': {
    inputs: [input('bridge', 'map-layer')],
    render({ bridge }, { origin, options }) {
      return { meshes: bridgeApproaches(origin, bridge, options), sources: [] };
    },
  },
  'landmark:sutro-tower': {
    inputs: [],
    render() {
      return { meshes: sutroTowerMeshes(), sources: [] };
    },
  },
  'gen:embarcadero-plaza': {
    inputs: [],
    render(_, { origin }) {
      return { meshes: embarcaderoPlazaMeshes(origin), sources: [] };
    },
  },
  ...Object.fromEntries(Object.keys(landmarkModels).map(id => [`landmark:${id}`, {
    inputs: [datasetPort],
    render({ dataset }, settings, materials) {
      const variants = new Map();
      const meshes = makeMeshes({ ...settings, landmarks: { [id]: { lod: settings.lod } } },
        [{ ...dataset, layer: { ...settings.options, source: dataset.id } }], materials,
        { ground: false, landmarksOnly: true }, variants);
      return { meshes, sources: [dataset.id], variants };
    },
  }])),
};


const builderFor = type => Object.hasOwn(layerBuilders, type) ? layerBuilders[type] : undefined;

function definitionFor(type, settings, defaults = true, instanceId = '') {
  settings = { ...settings, instanceId };
  const { inputs: ports, outputs = [] } = builderFor(type);
  const nodes = [
    ...ports.map(port => node(`in-${port.name}`, GRAPH_INPUT,
      { portName: port.name, dataType: port.type, optional: port.optional, multi: port.multi })),
    ...Object.entries(settings).map(([name, value]) => node(`prop-${name}`, GRAPH_PROP, {
      propName: name, dataType: typeof value === 'object' ? (Array.isArray(value) ? 'array' : 'object') : typeof value,
      default: defaults ? value : undefined,
    })),
    node('build', 'map:build-layer', { type, ...Object.fromEntries(Object.keys(settings)
      .map(name => [name === 'instanceId' ? 'id' : name, { ref: `./prop-${name}` }])) }),
    node('out-layer', GRAPH_OUTPUT, { portName: layerPort.name, dataType: layerPort.type }),
    ...outputs.map(port => node(`out-${port.name}`, GRAPH_OUTPUT, { portName: port.name, dataType: port.type })),
  ];
  return subnetToDefinition({
    name: 'layer', type: SUBNET, nodes, edges: [
      ...ports.map(port => edge(`in-${port.name}`, 'value', 'build', port.name)),
      edge('build', 'layer', 'out-layer', 'value'),
      ...outputs.map(port => edge('build', port.name, `out-${port.name}`, 'value')),
    ],
  }, { context, ...parseType(type) });
}

export const definitionHash = definition => hashOf({ nodes: [], edges: [], definitions: [definition] });

export function configGraph(name, config) {
  const nodes = [];
  const edges = [];
  const datasets = new Set();
  const add = (name, type, values) => nodes.push(node(name, type, values));
  const wire = (...args) => edges.push(edge(...args));
  const frame = { district: name, bbox: config.bbox, origin: config.origin };
  function dataset(options) {
    const dataset = options.source;
    const id = `data-${dataset}`;
    if (!datasets.has(dataset)) add(id, 'source:datasf', {
      district: name, dataset, bbox: config.bbox, maxFeatures: options.maxFeatures,
    });
    datasets.add(dataset);
    return id;
  }
  const highlights = config.layers.filter(layer => layer.kind === 'landmarks');
  add('ground', 'geo:ground', { ...frame, groundColor: config.groundColor, groundMaterial: config.groundMaterial });
  wire('ground', 'layer', 'district', 'layers');
  for (const [index, options] of config.layers.entries()) {
    if (options.kind === 'landmarks') continue;
    const type = configuredLayers[options.kind];
    if (!type) throw new Error(`Unknown layer: ${options.kind}`);
    const building = options.kind === 'buildings';
    const id = config.layers.filter(layer => layer.kind === options.kind).length === 1
      ? parseType(type).name : `${parseType(type).name}-${index}`;
    const settings = { ...frame, options, ...(building && {
      heightScale: config.heightScale, excludeLandmarks: Object.keys(config.landmarks ?? {}),
      ...(highlights.length && { highlightOptions: highlights }),
    }) };
    add(id, type, settings);
    wire(dataset(options), 'dataset', id, 'dataset');
    if (building) for (const highlight of highlights) wire(dataset(highlight), 'dataset', id, 'highlights');
    wire(id, 'layer', 'district', 'layers');
    if (building) for (const [landmark, { lod }] of Object.entries(config.landmarks ?? {})) {
      const landmarkId = `landmark-${landmark}${id === 'buildings' ? '' : `-${index}`}`;
      add(landmarkId, `landmark:${landmark}`, { ...frame, options, heightScale: config.heightScale, lod });
      wire(dataset(options), 'dataset', landmarkId, 'dataset');
      wire(landmarkId, 'layer', 'district', 'layers');
    }
  }
  add('district', 'scene:compose', {});
  return { name, context, nodes, edges };
}

export async function districtGraph(name, config) {
  if (!config.graph) return configGraph(name, config);
  const { file, readJson } = await import('./files.mjs');
  const graph = await readJson(file(`districts/${name}.fbp.json`));
  for (const [name, { district, layer }] of Object.entries(config.layerImports ?? {})) {
    if (![district, layer].every(id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
      throw new Error(`Invalid district layer import for ${name}`);
    }
    const source = await readJson(file(`districts/${district}.fbp.json`));
    const imported = source.nodes.find(node => node.name === layer);
    const local = graph.nodes.find(node => node.name === name);
    if (!local || imported?.type !== local.type || !(builderFor(local.type) || local.type === buildingType)) {
      throw new Error(`Invalid district layer import ${district}/${layer} for ${name}`);
    }
    const settings = Object.fromEntries([...imported.props ?? [], ...local.props ?? []].map(({ name, value }) => [name, value]));
    local.props = props(settings);
  }
  const nodes = new Map(graph.nodes.map(node => [node.name, node]));
  for (const layer of graph.nodes) {
    const settings = Object.fromEntries((layer.props ?? []).map(({ name, value }) => [name, value]));
    if (!settings.options?.roadLayer) continue;
    const { roadLayer, ...options } = settings.options;
    const roads = nodes.get(roadLayer);
    const widths = roads?.props?.find(prop => prop.name === 'options')?.value;
    if (roads?.type !== 'geo:roads' || !Number.isFinite(widths?.widthM)) {
      throw new Error(`Invalid road width source for ${layer.name}: ${roadLayer}`);
    }
    const { widthM, classWidthsM, streetWidthsM } = widths;
    layer.props = props({ ...settings, options: { ...options, roadWidths: { widthM, classWidthsM, streetWidthsM } } });
  }
  for (const [name, options] of Object.entries(config.layerOptions ?? {})) {
    const layer = graph.nodes.find(node => node.name === name);
    if (!layer || !builderFor(layer.type) || !options || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error(`Invalid district layer options for ${name}`);
    }
    const settings = Object.fromEntries((layer.props ?? []).map(({ name, value }) => [name, value]));
    layer.props = props({ ...settings, options: { ...settings.options, ...options } });
  }
  return graph;
}

function executionHost(materials, { offline = false, offlineSamples = offline, tileFeatures, fetchPage, fetchTile, exaggeration, terraform } = {}) {
  const liveDatasets = new Map();
  function host(type, inputs, outputs, names, impl) {
    return { context, ...parseType(type), inputs, outputs, props: names.map(name => ({ name })), impl };
  }
  const loadDem = createDemLoader(fetchTile);
  return [
    buildingHost,
    host('terrain:drawing', [], [input('drawing', 'object')], ['drawing'], (_, { drawing }) => ({ drawing })),
    host('map:layer-geometry', [layerPort], [input('geometry', 'object')], [],
      ({ layer }) => ({ geometry: { kind: 'merge', geometries: layer.meshes.map(mesh => mesh.geometry) } })),
    host('geo:place', [input('geometry', 'object'), input('point', 'object')], [input('geometry', 'object')], ['orient'],
      (inputs, props) => {
        const { geometry } = evaluateGeometry('geo:place', inputs, props);
        return { geometry: { ...geometry, lot: inputs.point.lot, attributes: inputs.point.attributes } };
      }),
    host('geo:merge', [input('items', 'array', true), input('a', 'object', true), input('b', 'object', true)],
      [input('geometry', 'object')], [], inputs => evaluateGeometry('geo:merge', inputs)),
    host('source:dem', [], [input('dem', 'dem-grid')], ['bbox', 'origin', 'zoom', 'spacingM'],
      async (_, settings) => ({ dem: await loadDem({ ...settings, exaggeration }) })),
    host('terrain:terraform', [input('dem', 'dem-grid')], [input('dem', 'dem-grid')], ['edits'],
      ({ dem }, { edits }) => ({ dem: terraform
        ? { ...dem, grid: applyTerrainEdits({ ...dem.grid, heights: Array.from(dem.grid.heights) }, edits) }
        : dem })),
    host('scene:terrain', [input('dem', 'dem-grid'), input('base', 'map-layers', true), input('live', 'map-layers', true)],
      [input('preview', 'terrain-preview')], ['shoreline'],
      ({ dem, base, live }, { shoreline }) => ({ preview: placeTerrainLayers(dem, base, live, { shoreline, exaggeration }) })),
    ...['source:datasf', 'source:datasf-live'].map(type =>
      host(type, [], [datasetPort], ['dataset', 'district', 'bbox', 'currentPortal', 'where', 'maxPositions', 'maxFeatures', 'offlinePoints', 'marginMeters'],
        async (_, { dataset: id, bbox, where, maxPositions, maxFeatures, offlinePoints = [] }) => {
          if (tileFeatures) return { dataset: { id, source: sources[id], features: tileFeatures[id] ?? [] } };
          if (offline) return { dataset: { id, source: sources[id], features: (offlineSamples ? offlinePoints : []).map(({ point, properties }) =>
            ({ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties })) } };
          const key = JSON.stringify([id, bbox, where, maxPositions, maxFeatures]);
          if (!liveDatasets.has(key)) {
            liveDatasets.set(key, loadDataSf(id, bbox, { where, maxPositions, maxFeatures, fetchPage }));
          }
          return { dataset: { id, source: sources[id], features: await liveDatasets.get(key) } };
        })),
    host('source:gbfs', [], [datasetPort], ['baseUrl', 'bbox', 'maxStations'],
      async (_, { baseUrl, bbox, maxStations }) => {
        const key = JSON.stringify(['gbfs', baseUrl, bbox, maxStations]);
        if (!liveDatasets.has(key)) {
          liveDatasets.set(key, offline
            ? { id: BAY_WHEELS_SOURCE.id, source: { ...BAY_WHEELS_SOURCE, id: 'stationId' }, features: [] }
            : loadGbfsStations({ baseUrl, bbox, maxStations, fetchPage }));
        }
        return { dataset: await liveDatasets.get(key) };
      }),
    host('source:planting-rows', [], [datasetPort], ['dataset', 'species', 'reference', 'rows'],
      (_, { dataset: id, species, reference, rows }) => {
        const features = plantingFeatures(id, species, rows);
        const source = { id: 'id', method: 'interpolated planting rows', reference };
        return { dataset: { id, source, features } };
      }),
    host('source:ground-cover', [], [datasetPort], ['dataset', 'cover', 'method', 'reference', 'patches'],
      (_, { dataset: id, cover, method, reference, patches }) => {
        const features = groundCoverFeatures(id, cover, patches);
        return { dataset: { id, source: { id: 'id', method, reference }, features } };
      }),
    host('map:build-layer', [...new Map(Object.values(layerBuilders)
      .flatMap(builder => builder.inputs).map(port => [port.name, input(port.name, port.multi ? 'array' : port.type, true)])).values()],
    [layerPort, ...new Map(Object.values(layerBuilders).flatMap(builder => builder.outputs ?? [])
      .map(port => [port.name, port])).values()],
    ['id', 'type', 'district', 'bbox', 'origin', 'heightScale', 'lod', 'style', 'options', 'highlightOptions',
      'excludeLandmarks', 'groundColor', 'groundMaterial', 'curve', 'distance', 'miterLimit'],
    (inputs, { id, type, ...settings }) => {
      const defined = Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
      const builder = builderFor(type);
      const result = builder.render(inputs, defined, materials, id);
      for (const [key, variant] of result.variants ?? []) {
        variant.definition = definitionFor(type, { ...defined, lod: Number(key.split('/')[1]) });
      }
      const outputs = (builder.outputs ?? []).map(({ name }) => [name, result[name] ?? null]);
      const moduleSettings = builder.moduleSettings?.(inputs, defined) ?? defined;
      return { ...Object.fromEntries(outputs),
        layer: { ...result, id: id || undefined, definition: definitionFor(type, moduleSettings) } };
    }),
    ...['scene:compose', 'scene:live'].map(type =>
      host(type, [input('base', 'map-layers', true), { ...layerPort, name: 'layers', multi: true }],
        [input('layers', 'map-layers')], [], ({ base, layers }) => ({ layers: [...(base ?? []), ...(layers ?? [])] }))),
  ];
}

function runnableGraph(graph) {
  const layers = graph.nodes.filter(node => builderFor(node.type) || node.type === buildingType);
  const graphDefinitions = [...(graph.definitions ?? [])];
  if (!graphDefinitions.some(def => def.context === context && definitionType(def) === buildingType)) {
    graphDefinitions.push(buildingDefinition);
  }
  const types = new Set(graphDefinitions.map(definitionType));
  const instances = new Map();
  for (const layer of layers) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(layer.name)) throw new Error(`Invalid layer name: ${layer.name}`);
    if (types.has(layer.type)) continue;
    const settings = layers.filter(candidate => candidate.type === layer.type)
      .flatMap(candidate => candidate.props ?? []);
    graphDefinitions.push(definitionFor(layer.type,
      Object.fromEntries(settings.map(({ name, value }) => [name, value])), false));
    types.add(layer.type);
  }
  const generated = new Set(graphDefinitions.filter(def => def.props?.some(prop => prop.name === 'instanceId')).map(definitionType));
  for (const layer of layers) if (generated.has(layer.type)) {
    const settings = (layer.props ?? []).filter(prop => prop.name !== 'instanceId');
    instances.set(layer.name, { ...layer, props: [...settings, { name: 'instanceId', value: layer.name }] });
  }
  return { ...graph, nodes: graph.nodes.map(node => instances.get(node.name) ?? node), definitions: graphDefinitions };
}



export async function executeDistrict(graph, materials, { target = 'district', includeLive, ...options } = {}) {
  const runnable = runnableGraph(graph);
  const definitions = executionHost(materials, options);
  const targets = [target, ...((includeLive ?? !options.offline)
    ? graph.nodes.filter(node => node.type === 'scene:live').map(node => node.name) : [])];
  const scenes = new Map(await Promise.all(targets.map(async outputNode => {
    const layers = await evaluate(runnable, { definitions, outputNode, outputPort: 'layers' });
    return [outputNode, layers.map(layer => ({
      ...layer, id: layer.id ?? definitionType(layer.definition).replace(':', '-'),
    }))];
  })));
  return { scenes };
}

export function executeTerrain(graph, materials, { config, base, includeLive, ...options }) {
  graph ??= { name: 'terrain', context, nodes: [], edges: [] };
  const { origin, terrain: { bbox = config.bbox, zoom, spacingM, edits = [], shoreline } } = config;
  const runtimeGraph = {
    ...graph,
    nodes: [
      ...graph.nodes,
      node('data-terrain', 'source:dem', { bbox, origin, zoom, spacingM }),
      node('terraform', 'terrain:terraform', { edits }),
      node('terrain-preview', 'scene:terrain', { shoreline }),
    ],
    edges: [
      ...graph.edges,
      edge('data-terrain', 'dem', 'terraform', 'dem'),
      edge('terraform', 'dem', 'terrain-preview', 'dem'),
      ...(base ? [edge(base, 'layers', 'terrain-preview', 'base')] : []),
      ...graph.nodes.filter(node => (includeLive ?? !options.offline) && node.type === 'scene:live').slice(0, 1)
        .map(node => edge(node.name, 'layers', 'terrain-preview', 'live')),
    ],
  };
  return evaluate(runnableGraph(runtimeGraph), {
    definitions: executionHost(materials, options),
    outputNode: 'terrain-preview', outputPort: 'preview',
  });
}

export async function executeLayer(definition, inputs, materials, settings = {}, output = 'layer') {
  return evaluate(definition.graph, {
    definitions: executionHost(materials, { offline: true }),
    outputNode: `out-${output}`, outputPort: 'value', inputs, props: settings,
  });
}
