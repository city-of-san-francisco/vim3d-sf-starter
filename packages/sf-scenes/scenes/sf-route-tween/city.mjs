import {
  AdditiveBlending, BackSide, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, FogExp2, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createExtrudeGeometry, createMeshGeometry } from '@constructive-3d/threejs/esm/geometry.js';
import { extent, scanline } from '../../src/geometry.mjs';
import { landmarkModels } from '../../src/landmarks.mjs';
import map from './map.json' with { type: 'json' };
import { project } from './map-config.mjs';
import { makeRail, terrainHeight } from './route.mjs';

const haze = new Color('#8385a6');
const grade = (x, z) => Math.max(0.25, terrainHeight(x, z));
const sun = [-0.61, 0.19, 0.77];
const skyColor = `
  vec3 atmosphere(vec3 ray) {
    vec3 d = normalize(ray);
    float height = smoothstep(-0.13, 0.56, d.y);
    float glow = max(0.0, dot(d, normalize(sun)));
    vec3 horizon = mix(vec3(.28,.29,.43), vec3(.88,.41,.24), pow(glow, 6.));
    vec3 color = mix(horizon, vec3(.038,.065,.17), height);
    return color + vec3(1.3,.66,.29) * (pow(glow, 50.)*.23 + smoothstep(.99965,.9998,glow));
  }
`;

function sky() {
  const mesh = new Mesh(new SphereGeometry(1, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { sun: { value: sun } },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 sun;
      ${skyColor}
      void main() {
        gl_FragColor = vec4(atmosphere(ray), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

function terrain() {
  const { columns, rows, origin: [left, top], spacing: [dx, dz], heights } = map.terrain;
  const xyz = [], colors = [], indices = [];
  const earth = new Color('#565667'), park = new Color('#48594e'), shore = new Color('#83797a');
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const k = j * columns + i;
    const x = left + i * dx, z = top + j * dz, y = heights[k];
    xyz.push(x, y, z);
    const hill = Math.max(0, 1 - Math.hypot(x + 475, z + 1000) / 280);
    colors.push(...earth.clone().lerp(park, hill).lerp(shore, y < 4 ? 0.28 : 0).toArray());
    if (j < rows - 1 && i < columns - 1) indices.push(k, k + columns, k + 1, k + 1, k + columns, k + columns + 1);
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(xyz, 3))
    .setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
}

function water() {
  const material = new MeshStandardMaterial({ color: '#426982', roughness: 0.5, metalness: 0.26 });
  material.onBeforeCompile = shader => {
    shader.uniforms.sun = { value: sun };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 bay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nbay = position.xy;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 bay; uniform vec3 sun; ${skyColor}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float swell = .52*sin(bay.x*.031 + sin(bay.y*.019)) + .23*sin(bay.y*.13 + bay.x*.083);
        diffuseColor.rgb *= 1. + .11*swell;
        diffuseColor.rgb += vec3(.052,.048,.057)*pow(.5+.5*swell,3.0);`)
      .replace('#include <tonemapping_fragment>', `
        vec3 ray = vec3(bay.x, .2, -bay.y) - cameraPosition;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, atmosphere(ray), smoothstep(2600., 10200., length(ray)));
        #include <tonemapping_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  const mesh = new Mesh(new PlaneGeometry(48000, 48000), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.2;
  return mesh;
}

function strip(path, width, lift, positions, indices) {
  const base = positions.length / 3;
  for (let i = 0; i < path.length; i++) {
    const [x, y, z] = path[i];
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[2] - a[2], scale = width / 2 / (Math.hypot(dx, dz) || 1);
    positions.push(x - dz * scale, y + lift, z + dx * scale, x + dz * scale, y + lift, z - dx * scale);
    const k = base + 2 * i;
    if (i > 0) indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
  }
}

function stripGeometry(positions, indices) {
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function roads() {
  const positions = [], indices = [], shoulders = [], shoulderIndices = [];
  for (const [, , , direction, streetClass, points] of map.streets) {
    if (points.length < 2) continue;
    const { rail } = makeRail(points);
    const width = direction === '-' ? 4 : streetClass === 3 ? 15 : streetClass === 4 ? 12 : 8;
    strip(rail, width + 3, 0.26, shoulders, shoulderIndices);
    strip(rail, width, 0.32, positions, indices);
  }
  const group = new Group();
  group.add(new Mesh(stripGeometry(shoulders, shoulderIndices), new MeshBasicMaterial({ color: '#74717c', side: DoubleSide })),
    new Mesh(stripGeometry(positions, indices), new MeshBasicMaterial({ color: '#353c4c', side: DoubleSide })));
  return group;
}

export function makeRibbon(path, street) {
  const group = new Group();
  const positions = [], indices = [];
  strip(path, street ? 14 : 32, 0, positions, indices);
  const geometry = stripGeometry(positions, indices);
  geometry.setAttribute('crossTrack', new Float32BufferAttribute(path.flatMap(() => [-1, 1]), 1));
  const mesh = new Mesh(geometry, new ShaderMaterial({
    side: DoubleSide, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { hue: { value: new Color(street ? '#62fce3' : '#ffb477') } },
    vertexShader: `
      attribute float crossTrack;
      varying float edge;
      void main() {
        edge = crossTrack;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 hue;
      varying float edge;
      void main() {
        float d = abs(edge);
        float core = 1. - smoothstep(.05, .17 + fwidth(d), d);
        float glow = .27 * pow(1. - d, 2.5);
        gl_FragColor = vec4(mix(hue, vec3(.78,1.,.93), .48 * core), .84 * core + glow);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 3;
  group.add(mesh);
  return group;
}

const anchors = new Map(Object.entries(landmarkModels).map(([id, { anchor }]) => [id, project(anchor)]));

export function landmarkPose({ id, height }) {
  const [x, z] = anchors.get(id);
  const y = grade(x, z);
  const pullback = id === 'ferry-building' ? 240 : id === 'coit-tower' ? 205 : 150 + height * 0.56;
  const angle = id === 'coit-tower' ? -0.38 : id === 'ferry-building' ? -0.32 : 0.27;
  const ex = x + pullback * Math.cos(angle), ez = z + pullback * Math.sin(angle);
  const target = [x, y + height * 0.45, z];
  let ey = y + 59 + height * 0.37;
  for (const [buildingHeight, ring] of map.buildings) {
    const [left, top, right, bottom] = extent(ring);
    if (right < Math.min(x, ex) || left > Math.max(x, ex) || bottom < Math.min(z, ez) || top > Math.max(z, ez)) continue;
    const roof = buildingHeight + grade(...ring[0]);
    for (let i = 0; i <= 12; i++) {
      const u = i / 20;
      const px = ex + (x - ex) * u, pz = ez + (z - ez) * u;
      if (px < left || px > right || pz < top || pz > bottom) continue;
      if (scanline([ring], pz).some(([a, b]) => a <= px && px <= b)) ey = Math.max(ey, (roof + 28 - u * target[1]) / (1 - u));
    }
  }
  return { eye: [ex, ey, ez], target };
}

function landmarkMeshes(landmark, ring) {
  const { id, height, size: [w, d] } = landmark;
  const [x, z] = anchors.get(id);
  if (!ring) {
    const angle = id === 'ferry-building' ? -1.12 : -0.66;
    ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [
      x + (u * w * Math.cos(angle) - v * d * Math.sin(angle)) / 2,
      z + (u * w * Math.sin(angle) + v * d * Math.cos(angle)) / 2,
    ]);
  }
  return landmarkModels[id].build({ rings: [ring], base: grade(x, z), heightScale: 1, height, lod: 2 }).parts;
}

function buildings(landmarks) {
  const palette = ['#776b71', '#8a7775', '#a1877e', '#686c82', '#99919a', '#65768a', '#7791a2'].map(c => new Color(c));
  const batches = new Map();
  function append(geometry, color, roughness, emission, facade = false) {
    const key = JSON.stringify([color, roughness, emission, facade]);
    if (!batches.has(key)) batches.set(key, { color, roughness, emission, facade, geometries: [] });
    batches.get(key).geometries.push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  const rings = new Map();
  for (const [height, ring] of map.buildings) {
    const landmark = landmarks.find(({ id }) => {
      const [x, z] = anchors.get(id);
      return scanline([ring], z).some(([l, r]) => l <= x && x <= r);
    });
    if (landmark) {
      if (!rings.has(landmark.id)) rings.set(landmark.id, ring);
      continue;
    }
    const [x, z] = ring[0], ground = ring.reduce((low, [a, b]) => Math.min(low, grade(a, b)), Infinity);
    const variant = Math.abs(Math.round(x * 11 + z * 31)) % palette.length;
    append(createExtrudeGeometry(ring, height + 2, ground - 2), palette[variant], 0.72, undefined, true);
  }
  for (const landmark of landmarks) for (const part of landmarkMeshes(landmark, rings.get(landmark.id))) {
    const g = part.geometry;
    const geometry = g.primitive === 'extrude' ? createExtrudeGeometry(g.footprint, g.height, g.base)
      : createMeshGeometry(g.positions, g.indices, undefined, g.normals, g.smooth);
    append(geometry, new Color(part.color), part.roughness ?? 0.56, part.emission);
  }
  const group = new Group();
  for (const { color, roughness, emission, facade, geometries } of batches.values()) {
    const material = new MeshStandardMaterial({ color, roughness, ...(emission && {
      emissive: emission.color ?? color, emissiveIntensity: emission.strength ?? 1,
    }) });
    if (facade) material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 facadePoint;\nvarying vec3 facadeNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfacadePoint = position; facadeNormal = normal;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 facadePoint;\nvarying vec3 facadeNormal;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec2 meter = vec2(dot(facadePoint.xz, normalize(vec2(-facadeNormal.z, facadeNormal.x)+vec2(.00001)))/3.2, facadePoint.y/3.36);
          vec2 cell = fract(meter);
          vec2 aa = fwidth(meter);
          vec2 gate = smoothstep(vec2(.16,.22)-aa, vec2(.16,.22)+aa, cell)
            * (1.-smoothstep(vec2(.73,.69)-aa,vec2(.73,.69)+aa,cell));
          float window = gate.x*gate.y * (1.-abs(facadeNormal.y)) * (1.-smoothstep(.30,.54,max(aa.x,aa.y)));
          float lamp = step(.82, fract(sin(dot(floor(meter),vec2(12.9898,78.233)))*43758.5453));
          diffuseColor.rgb *= mix(1., .42, window);
          totalEmissiveRadiance += vec3(1.,.47,.15)*.37*window*lamp;`);
    };
    group.add(new Mesh(mergeGeometries(geometries), material));
    for (const geometry of geometries) geometry.dispose();
  }
  return group;
}

export function mountCity(scene, landmarks) {
  scene.fog = new FogExp2(haze, 0.00021);
  const rim = new DirectionalLight('#ffd0a8', 2.0);
  rim.position.set(...sun).multiplyScalar(10_000);
  scene.add(sky(), water(), terrain(), roads(), buildings(landmarks),
    new HemisphereLight('#b1c9ff', '#75625e', 2.1), rim);
}
