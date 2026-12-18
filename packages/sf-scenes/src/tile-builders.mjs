import { borders, resampleGeoJSON, toSceneCurves, toSceneFills } from '@constructive-3d/geojson';
import { EXTRUDE_TILE, updateProceduralGeometry } from '@constructive-3d/threejs/esm/geometry.js';
import { Color, Group, LineBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import materials from '../materials/catalog.json' with { type: 'json' };
import { clipSegment } from './geometry.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { executeDistrict } from './map-graph.mjs';
import { evaluateGeometry } from './native-geometry.mjs';
import { placeTerrainLayers } from './terrain-preview.mjs';

export const districtTileType = 'geo:sf-datasf-layer';
export const neighborhoodTileType = 'geo:sf-neighborhoods';

function geometryDescriptor({ primitive, inputs, bounds, ...props }, ground) {
  if (['mesh', 'extrude', 'curve', 'points'].includes(primitive)) return { primitive, ...props };
  const resolved = Object.fromEntries(Object.entries(inputs ?? {}).map(([port, input]) =>
    [port, geometryDescriptor(input, ground)]));
  if (primitive === 'projection-map' && !resolved.heightfield && ground) resolved.heightfield = ground;
  return evaluateGeometry(`geo:${primitive}`, resolved, props).geometry;
}

function meshGroup(meshes, ground) {
  const group = new Group();
  const textures = new Map();
  for (const mesh of meshes) {
    const { name, color, material, roofMaterial, tint, emission, ambient, roughness, metalness, geometryOffsetY, opacity } = mesh;
    const surface = key => {
      const style = materials[key];
      if (style && typeof document !== 'undefined' && !textures.has(key)) {
        const texture = new TextureLoader().load(`materials/${style.baseColorTexture}`);
        texture.colorSpace = SRGBColorSpace;
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.repeat.setScalar(EXTRUDE_TILE / style.tileSizeM);
        textures.set(key, texture);
      }
      return new MeshStandardMaterial({ color: style && !tint ? '#ffffff' : color,
        map: textures.get(key) ?? null, ...(roughness !== undefined && { roughness }),
        ...(metalness !== undefined && { metalness }),
        ...(emission && { emissive: emission.color ?? color, emissiveIntensity: emission.strength ?? 1 }),
        ...(ambient && { emissive: typeof ambient === 'string' ? ambient : color }),
        ...(opacity < 1 && { transparent: true, opacity, depthWrite: false }) });
    };
    const object = new Group();
    if (mesh.geometry) {
      let lineMaterial;
      const line = () => lineMaterial ??= new LineBasicMaterial({ color });
      updateProceduralGeometry(object, geometryDescriptor(mesh.geometry, ground), surface(material),
        key => surface(key ?? roofMaterial ?? material), { line });
      object.position.y = geometryOffsetY ?? 0;
    } else {
      updateProceduralGeometry(object, { primitive: 'box', args: mesh.size }, surface(material), surface, {});
      object.position.set(mesh.center[0], mesh.base + mesh.size[1] / 2, mesh.center[1]);
      object.rotation.y = mesh.yaw;
    }
    object.name = name;
    if (emission?.pulseHz) {
      object.traverse(child => {
        if (!child.isMesh) return;
        const materials = [child.material].flat();
        child.onBeforeRender = () => {
          const cycle = (performance.now() - started) / 1000 * emission.pulseHz + (emission.pulsePhase ?? 0);
          for (const material of materials) {
            material.emissiveIntensity = emission.strength * (0.82 + 0.18 * Math.cos(2 * Math.PI * cycle));
          }
        };
      });
    }
    group.add(object);
  }
  return group;
}

function sample(features, settings) {
  return settings.maxPositions === undefined ? features
    : resampleGeoJSON({ type: 'FeatureCollection', features }, { maxPositions: settings.maxPositions }).features;
}

function* outlinePaths(vertices, ground, offset) {
  if (!ground) {
    yield vertices.map(([x, , z]) => [x, offset, z]);
    return;
  }
  const points = vertices.map(([x, , z]) => [x, z]);
  const [west, south, east, north] = ground.bounds;
  const onGrid = ([x, z]) => [Math.max(west, Math.min(east, x)), 0, Math.max(south, Math.min(north, z))];
  let run = [];
  for (let i = 1; i < points.length; i++) {
    const segment = clipSegment(points[i - 1], points[i], ground.bounds);
    const [x, z] = points[i - 1];
    if (run.length && (!segment || x < west || x > east || z < south || z > north)) {
      yield ground.drapeCurve(run, { offset });
      run = [];
    }
    if (segment) {
      if (!run.length) run.push(onGrid(segment[0]));
      run.push(onGrid(segment[1]));
    }
  }
  if (run.length) yield ground.drapeCurve(run, { offset });
}

const settingsProp = { name: 'settings', type: 'object', required: true };
const match = (properties, rule) => Object.entries(rule).every(([key, value]) => properties?.[key] === value);
const highlight = new Color('#ffffff');
const started = performance.now();

export default [
  {
    type: districtTileType,
    sourcePorts: ['auxiliary'],
    props: [settingsProp],
    async build({ features, sources }, { props: { settings: { subgraph, target, primary, secondary, terrain } } }) {
      const tileFeatures = {
        [primary.dataset]: sample(features, primary),
        ...(secondary && { [secondary.dataset]: sample(sources?.auxiliary ?? [], secondary) }),
      };
      const { scenes } = await executeDistrict(subgraph, materials, { target, offline: true, tileFeatures });
      const layers = scenes.get(target);
      const placed = terrain ? placeTerrainLayers(terrain, layers).layers : layers;
      return meshGroup(placed.flatMap(({ meshes }) => meshes), terrain?.grid);
    },
  },
  {
    type: neighborhoodTileType,
    props: [settingsProp],
    build({ features }, { origin, props: { settings: { style, terrain } } }) {
      const ground = terrain && groundSampler(terrain.grid);
      const meshes = [];
      const visibleFeatures = [];
      for (const feature of sample(features, style)) {
        const { color, visible } = { ...style.default, ...style.rules.find(rule => match(feature.properties, rule.match)) };
        if (visible === false) continue;
        visibleFeatures.push(feature);
        const steps = style.sequence?.order.flatMap((rule, index) => match(feature.properties, rule) ? [index] : []) ?? [];
        for (const { geometry } of toSceneFills(feature, origin)) {
          const surface = ground ? ground.drapeSurface(geometry, 2) : geometry;
          if (surface) meshes.push({ name: 'neighborhood-fill', geometry: surface, color, ambient: color, steps });
        }
      }
      for (const { geometry } of toSceneCurves(borders({ type: 'FeatureCollection', features: visibleFeatures }), origin)) {
        for (const vertices of outlinePaths(geometry.vertices, ground, 8)) {
          meshes.push({ name: 'neighborhood-outline', geometry: { ...geometry, vertices }, color: style.borderColor });
        }
      }
      const group = meshGroup(meshes);
      meshes.forEach(({ steps }, i) => {
        if (!steps?.length) return;
        const { stepSeconds, order } = style.sequence;
        group.children[i].traverse(object => {
          if (!object.isMesh) return;
          const color = object.material.emissive.clone();
          object.onBeforeRender = () => {
            const step = ((performance.now() - started) / 1000 / stepSeconds) % order.length;
            const pulse = steps.reduce((sum, index) => {
              const phase = Math.max(0, Math.min(1, step - index));
              return sum + 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
            }, 0);
            object.material.emissive.copy(color).lerp(highlight, 0.44 * pulse);
          };
        });
      });
      return group;
    },
  },
];
