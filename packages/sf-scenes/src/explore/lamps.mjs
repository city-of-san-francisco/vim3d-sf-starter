/**
 * Street lamps, from Fly for Fog. A lamp is three things here, all made from one list.
 *
 * It is a post with a lit head, drawn as one small model repeated for every lamp of a tile.
 * It is an entry in a grid laid over the world square, one lamp to a cell, kept as a
 * texture: the ground, the roads and the walls read the cells round each pixel and work out
 * the light that falls on them, so a pool of light lies under every lamp and nowhere else.
 * And far off, where a head is smaller than a pixel, it is kept one pixel wide, so the city
 * seen from a hill is a field of steady points.
 *
 * The lamps stand where the streamed city places its streetlights (`drive-streetlights.mjs`).
 * Most are the amber of sodium; one in three is the whiter light of a newer lamp.
 */
import * as THREE from 'three';
import { hash2 } from './math.mjs';

const GRID = 768, POST = 7.5, ARM = 1.45;
/** How far a lamp's light is followed across the ground. Kept under three quarters of a cell, so the four cells round a pixel hold every lamp that reaches it. */
const REACH = 15;
export const SODIUM = [1.0, 0.6, 0.26], WHITE = [1.0, 0.86, 0.66];
const TINTS = [SODIUM, WHITE, [0.86, 0.93, 1.0], [1.0, 0.12, 0.06]];
const v3 = c => `vec3(${c.map(n => n.toFixed(3)).join(', ')})`;

/**
 * Declares `tLamps` and `vec3 lampLight(vec3 p, vec3 n)`: the light of the street lamps on a surface at `p` that faces `n`.
 * The shader must declare `uWorld` (`world-map.mjs`) first.
 */
export const LAMP_GLSL = /* glsl */ `
uniform highp sampler2D tLamps;
vec3 lampLight(vec3 p, vec3 n) {
  float lampCell = uWorld.z / ${GRID.toFixed(1)};
  vec2 corner = uWorld.xy - 0.5 * uWorld.z;
  ivec2 base = ivec2(floor((p.xz - corner) / lampCell - 0.5));
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 cell = clamp(base + ivec2(i, j), ivec2(0), ivec2(${GRID - 1}));
    vec4 l = texelFetch(tLamps, cell, 0);
    if (l.a < 0.5) continue;
    vec3 d = vec3(corner.x + float(cell.x) * lampCell + l.r, l.b, corner.y + float(cell.y) * lampCell + l.g) - p;
    float r2 = dot(d, d), w = clamp(1.0 - r2 / ${(REACH * REACH).toFixed(1)}, 0.0, 1.0);
    // Light thins with the square of the distance and with the slant it arrives at. 1 on the ground straight under a lamp.
    sum += mix(${v3(SODIUM)}, ${v3(WHITE)}, l.a - 1.0) * (min(${(POST * POST).toFixed(1)} / (r2 + 1.0), 2.4) * max(dot(n, d) * inversesqrt(r2 + 1e-4), 0.0) * w * w);
  }
  return sum;
}
`;

const VERTEX = /* glsl */ `
attribute float glow;
uniform float uPixel;
varying float vGlow;
varying vec3 vTint;
varying float vDim;
void main() {
  // The model's origin is the middle of its lit head. A head far off is made large enough to cover a pixel, or it would
  // flicker between pixels and mostly be missed.
  vec4 head = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float k = max(1.0, distance(cameraPosition, head.xyz) * uPixel / 0.34);
  // Made larger, it is made dimmer, though not by as much as it has grown: a far lamp is still a point that catches the eye.
  vDim = pow(k, -1.25);
  vGlow = glow;
  vTint = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(mix(position, position * k, glow), 1.0);
}
`;
const FRAGMENT = /* glsl */ `
uniform float uLamps;
uniform vec3 uZenith, uHorizon, uSunColor;
varying float vGlow;
varying vec3 vTint;
varying float vDim;
void main() {
  vec3 day = uZenith * 1.6 + uHorizon * 0.7 + uSunColor * 0.14 + 0.01;
  // A dark post, and a head that is frosted glass by day and a light by night.
  gl_FragColor = vec4(mix(vec3(0.05, 0.052, 0.055) * day, mix(vec3(0.42) * day, vTint * 13.0 * vDim, uLamps), vGlow), 1.0);
}
`;

/** A post and the arm that holds the head out over the road. The origin is where the head goes. */
const postGeometry = () => merge([[new THREE.CylinderGeometry(0.07, 0.1, POST + 0.1, 4, 1, true).translate(-ARM, -POST / 2 + 0.05, 0), 0], [new THREE.BoxGeometry(ARM, 0.07, 0.07).translate(-ARM / 2, 0.06, 0), 0]]);
function merge(parts) {
  const pos = [], glow = [];
  for (const [g, lit] of parts) {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); glow.push(lit); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  return out;
}

export class Lamps {
  constructor(sky, world) {
    this.eye = new THREE.Vector3();
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'explore-lamps';
    this.data = new Uint16Array(GRID * GRID * 4);
    const t = this.texture = new THREE.DataTexture(this.data, GRID, GRID, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    this.uniforms = { tLamps: { value: t } };
    this.pixel = { value: 0.001 };
    const u = sky.uniforms;
    this.material = new THREE.ShaderMaterial({ uniforms: { uPixel: this.pixel, uLamps: u.uLamps, uZenith: u.uZenith, uHorizon: u.uHorizon, uSunColor: u.uSunColor }, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    this.material.name = 'lamps';
    this.post = postGeometry();
    this.head = merge([[new THREE.BoxGeometry(0.62, 0.15, 0.3), 1]]);
    this.bulb = merge([[new THREE.OctahedronGeometry(0.2, 0), 1]]);
    this.tiles = new Map();
    this.count = 0;
  }

  /** Stands a tile's lamps. Each is `{ x, y, z, yaw }` with `y` the ground at its post and `yaw` turned toward the road. */
  addTile(key, bounds, placements) {
    const half = THREE.DataUtils.toHalfFloat, data = this.data, cells = [], spots = [];
    const { x: cx, y: cz, z: side } = this.world.value, cell = side / GRID, x0 = cx - side / 2, z0 = cz - side / 2;
    for (const { x: px, y, z: pz, yaw } of placements) {
      // The head hangs out over the road from the post.
      const tx = Math.sin(yaw), tz = Math.cos(yaw), x = px + tx * ARM, z = pz + tz * ARM;
      const ci = Math.floor((x - x0) / cell), cj = Math.floor((z - z0) / cell), k = (cj * GRID + ci) * 4;
      if (ci < 0 || cj < 0 || ci >= GRID || cj >= GRID || data[k + 3] !== 0 || !(y > 0.5)) continue;
      const white = hash2(Math.round(px * 3), Math.round(pz * 3)) < 0.33 ? 1 : 0;
      data[k] = half(x - x0 - ci * cell);
      data[k + 1] = half(z - z0 - cj * cell);
      data[k + 2] = half(y + POST);
      data[k + 3] = half(1 + white);
      cells.push(k);
      spots.push(x, y + POST, z, Math.atan2(-tz, tx), white);
    }
    let heads = null, posts = null;
    if (spots.length) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), n = spots.length / 5;
      heads = new THREE.InstancedMesh(this.head, this.material, n);
      posts = new THREE.InstancedMesh(this.post, this.material, n);
      for (let i = 0, o = 0; o < spots.length; i++, o += 5) {
        m.compose(at.set(spots[o], spots[o + 1], spots[o + 2]), q.setFromAxisAngle(up, spots[o + 3]), size);
        heads.setMatrixAt(i, m);
        posts.setMatrixAt(i, m);
        const tint = TINTS[spots[o + 4]];
        heads.setColorAt(i, c.setRGB(tint[0], tint[1], tint[2]));
      }
      for (const mesh of [heads, posts]) {
        mesh.matrixAutoUpdate = false;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
      }
      posts.visible = false;
      this.count += n;
    }
    this.tiles.set(key, { heads, posts, cells, bounds });
    this.texture.needsUpdate = true;
  }

  removeTile(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    for (const k of t.cells) this.data[k + 3] = 0;
    for (const mesh of [t.heads, t.posts]) if (mesh) { this.group.remove(mesh); mesh.dispose(); }
    if (t.heads) this.count -= t.heads.count;
    this.tiles.delete(key);
    this.texture.needsUpdate = true;
  }

  /** Lights that are not street lamps and have no post, such as a bridge's: x, y, z and a kind (amber, warm, cold, red) in turn. */
  addFixed(points) {
    const n = points.length / 4;
    if (!n) return null;
    const mesh = new THREE.InstancedMesh(this.bulb, this.material, n), m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, m.makeTranslation(points[i * 4], points[i * 4 + 1], points[i * 4 + 2]));
      const tint = TINTS[points[i * 4 + 3]];
      mesh.setColorAt(i, c.setRGB(tint[0], tint[1], tint[2]));
    }
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    return mesh;
  }

  /** Tells the lamps how much of the view one pixel takes, so that far ones can be kept a pixel wide, and draws posts only near the camera. */
  update(camera, pixelsHigh) {
    this.pixel.value = (2.6 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, pixelsHigh);
    const p = camera.getWorldPosition(this.eye);
    for (const { posts, bounds: [l, t, r, b] } of this.tiles.values()) {
      if (posts) posts.visible = Math.hypot(Math.max(l - p.x, 0, p.x - r), Math.max(t - p.z, 0, p.z - b), p.y * 0.5) < 420;
    }
  }
}

/** Adds the lamps' light to a standard material at night: a pool of light on whatever is under each lamp. */
export function litByLamps(material, { lamps, world, night, key, strength = 0.95 }) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.(shader, renderer);
    Object.assign(shader.uniforms, lamps.uniforms, { uWorld: world, uLampNight: night });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampPos;\nvarying vec3 vLampNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLampNormal = normalize(mat3(modelMatrix) * objectNormal);');
    // Declared last, just before main, so that whatever the material declared itself comes first.
    const declareWorld = shader.fragmentShader.includes('uniform vec3 uWorld;') ? '' : 'uniform vec3 uWorld;';
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${declareWorld}\nvarying vec3 vLampPos;\nvarying vec3 vLampNormal;\nuniform float uLampNight;\n${LAMP_GLSL}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nif (uLampNight > 0.002) totalEmissiveRadiance += diffuseColor.rgb * lampLight(vLampPos, normalize(vLampNormal)) * ${strength.toFixed(2)} * uLampNight;`);
  };
  const cacheKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${cacheKey ? cacheKey() : material.type}-lamps-${key}`;
  return material;
}
