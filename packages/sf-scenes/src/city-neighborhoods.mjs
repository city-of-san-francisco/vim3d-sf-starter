import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { borders, loadGeoJSON, resampleGeoJSON, toSceneCurves, toSceneFills } from '@vim3d/geojson';
import { file, readJson } from './files.mjs';
import { executeTerrain } from './map-graph.mjs';
import { groundMeshName } from './mesh-names.mjs';
import { neighborhoodSource, terrainBoundaryCommands } from './neighborhoods.mjs';
import { cityTerrainExtent, terrainExaggeration, terrainGeometry } from './terrain-preview.mjs';
import { geometryCommands, serializeObjects } from './vim3d.mjs';

const entry = file('scenes/sf-neighborhoods.vim3d');
const origin = { lat: 37.755, lon: -122.446, elevation: 0 };
const terrainFrame = {
  ...cityTerrainExtent,
  origin: [origin.lon, origin.lat],
};
const fillOffset = 2;
const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isMatch = match => match && typeof match === 'object' && !Array.isArray(match)
  && Object.keys(match).length > 0 && Object.values(match).every(value =>
    value === null || ['string', 'number', 'boolean'].includes(typeof value));
const matches = (properties, match) => Object.entries(match).every(([key, value]) =>
  Object.hasOwn(properties, key) && properties[key] === value);
const validStyle = style => style && typeof style === 'object'
  && (style.visible === undefined || typeof style.visible === 'boolean');
const number = value => Number(value.toFixed(8));

export const cityNeighborhoodOptions = {
  'neighborhood-style': { type: 'string' },
  'neighborhood-still': { type: 'boolean' },
};

function linearRgb(color) {
  return [1, 3, 5].map(offset => {
    const v = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return number(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  });
}

function validateStyle(config) {
  const { maxPositions, default: fallback, borderColor, rules, sequence } = config;
  if (!Number.isSafeInteger(maxPositions) || maxPositions <= 0 || !isColor(borderColor)
    || !validStyle(fallback) || !isColor(fallback.color)
    || !Array.isArray(rules) || !rules.every(rule => validStyle(rule) && isMatch(rule.match)
      && (rule.color === undefined || isColor(rule.color)))) {
    throw new Error('Invalid neighborhood style: expected maxPositions, borderColor, default color and property rules');
  }
  if (sequence && (!(sequence.stepSeconds >= 0.001) || !Number.isFinite(sequence.stepSeconds)
    || !Array.isArray(sequence.order) || !sequence.order.length || !sequence.order.every(isMatch)
    || !Number.isFinite(sequence.order.length * sequence.stepSeconds))) {
    throw new Error('Invalid neighborhood sequence: expected positive stepSeconds and an order of property matches');
  }
}

function fillLighting(name, rgb, steps, sequence) {
  if (!steps.length) return [`s ${name}`, `ambient ${rgb.join(' ')} 1`];
  const { stepSeconds, order } = sequence;
  const clock = `modulo($T, ${number(stepSeconds * order.length)})`;
  const pulse = steps.map(step =>
    `0.5 - 0.5 * cos($TAU * clamp((${clock} - ${number(step * stepSeconds)}) / ${number(stepSeconds)}, 0, 1))`).join(' + ');
  return ['ambr', 'ambg', 'ambb'].map((channel, i) =>
    `expr /obj/${name}/${channel} "${rgb[i]} + ${number((1 - rgb[i]) * 0.44)} * (${pulse})"`);
}

export async function cityNeighborhoodCommands(scene, options, { fetchPage, fetchTile } = {}) {
  if (resolve(scene) !== fileURLToPath(entry)) {
    if (Object.keys(cityNeighborhoodOptions).some(option => Object.hasOwn(options, option))) {
      throw new Error('Neighborhood style and still options require scenes/sf-neighborhoods.vim3d');
    }
    return [];
  }
  if (options['no-neighborhoods']) return [];
  const config = await readJson(options['neighborhood-style'] ?? file('scenes/sf-neighborhoods.style.json'));
  validateStyle(config);
  const borderHeight = Number(options['neighborhood-elevation'] ?? 8);
  if (!Number.isFinite(borderHeight)) throw new Error('Invalid neighborhood elevation: expected metres above the fills');

  const styleFor = ({ properties }) => ({
    ...config.default, ...config.rules.find(rule => matches(properties ?? {}, rule.match)),
  });
  let sampled;
  try {
    const geo = await loadGeoJSON(options['neighborhood-url'] ?? neighborhoodSource, {
      signal: AbortSignal.timeout(10000), fetch: fetchPage,
    });
    if (geo?.type !== 'FeatureCollection') throw new Error('Expected a GeoJSON FeatureCollection');
    const features = geo.features.filter(feature => styleFor(feature).visible !== false);
    sampled = resampleGeoJSON({ ...geo, features }, { topology: true, maxPositions: config.maxPositions });
  } catch (error) {
    console.warn(`Neighborhood surfaces unavailable: ${error.message}`);
    return [];
  }

  let ground;
  if (sampled.features.length && !options['no-terrain']) {
    const exaggeration = terrainExaggeration(options);
    try {
      ({ ground } = await executeTerrain(null, {}, { config: terrainFrame, fetchTile, exaggeration }));
    } catch (error) {
      console.warn(`Neighborhood terrain unavailable; using flat map: ${error.message}`);
    }
  }
  const meshes = [];
  const lighting = [];
  const visible = [];
  const sequence = options['neighborhood-still'] ? undefined : config.sequence;
  for (const feature of sampled.features) {
    const properties = feature.properties ?? {};
    const fills = toSceneFills(feature, origin);
    if (!fills.length) continue;
    visible.push(feature);
    const rgb = linearRgb(styleFor(feature).color);
    const steps = sequence?.order.flatMap((match, index) => matches(properties, match) ? [index] : []) ?? [];
    for (const { geometry: { primitive, positions, indices } } of fills) {
      const geometry = ground ? ground.drapeSurface({ primitive, positions, indices }, fillOffset)
        : { primitive, positions: positions.map((coordinate, i) => i % 3 === 1 ? 0 : coordinate), indices };
      if (!geometry) continue;
      const name = `neighborhood-fill-${meshes.length + 1}`;
      meshes.push({ name, color: '#000000', geometry });
      lighting.push(...fillLighting(name, rgb, steps, sequence));
      if (ground) lighting.push(`s ${name}`, `diffuse ${rgb.map(value => number(value * 0.5)).join(' ')} 1`);
    }
  }
  if (!meshes.length) return [];

  const curves = toSceneCurves(borders({ type: 'FeatureCollection', features: visible }), origin);
  const border = `diffuse ${linearRgb(config.borderColor).join(' ')} 1`;
  const boundaries = curves.flatMap(({ geometry }, i) => ground
    ? terrainBoundaryCommands(geometry.vertices, `neighborhood-outline-${i + 1}`, ground, fillOffset + borderHeight, border) : [
    'begin draw',
    ...geometry.vertices.map(([x, , z]) => [x, borderHeight, z].map(number).join(' ')),
    'end', `name neighborhood-outline-${i + 1}`, border,
  ]);
  return [
    `world origin ${origin.lat} ${origin.lon} ${origin.elevation}`,
    ...(ground ? [
      ...geometryCommands(groundMeshName, terrainGeometry(ground)),
      'add light', 'name Neighborhood-Relief', 'light directional',
      'rotate -55 1 0 0', 'diffuse 0.8 0.8 0.8 1',
    ] : []),
    serializeObjects(meshes, {}), ...lighting, ...boundaries,
  ];
}
