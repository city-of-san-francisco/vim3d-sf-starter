/**
 * The Illuminate Sprinter's special power: the 7×2 Wave Grid rack on its roof fires
 * real Wave Grid looks as beams the driver can point. Beams are drawn in world space
 * as camera-facing ribbons at least a pixel or so wide, so they read from the cab and
 * from a block away. Under Fly for Fog the ribbons keep only their core and write
 * depth, so the air pass hazes them by their own distance and bloom gives the glow.
 */
import {
  AdditiveBlending, BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix4, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3,
} from 'three';
import {
  LASER_AIMS, aimFor, aimToward, createLaserShow, fixtureDirection, slewAim, traceBeam,
} from './laser-show.mjs';
import { laserRackLayout } from './vehicles/laser-rack.mjs';

const BEAM_SEGMENTS = 24;

// Past the far plane a beam still reads against the sky, so it is pinned just inside it, not clipped.
// Only vertices in front of the camera move, so near-plane clipping of the ribbon is unchanged.
const PIN_TO_FAR = /* glsl */`
  #ifdef USE_REVERSED_DEPTH_BUFFER
    if (gl_Position.w > 0.0) gl_Position.z = max(gl_Position.z, gl_Position.w * 1e-6);
  #else
    if (gl_Position.w > 0.0) gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);
  #endif`;

const BEAM_VERTEX = /* glsl */`
#define HALO 3.5
attribute vec3 iStart;
attribute vec3 iEnd;
attribute vec3 iColor;
uniform float uPixel;
varying float vAcross;
varying float vAlong;
varying vec3 vColor;
void main() {
  vec3 a = (viewMatrix * vec4(iStart, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(iEnd, 1.0)).xyz;
  vec3 p = mix(a, b, position.z);
  vec3 axis = normalize(b - a + vec3(1e-6));
  vec3 side = cross(axis, normalize(p));
  float sideLength = length(side);
  side = sideLength > 1e-4 ? side / sideLength : vec3(1.0, 0.0, 0.0);
  float along = position.z * length(b - a);
  float physical = 0.014 + along * 0.0012;
  float core = max(physical, max(-p.z, 0.05) * uPixel * 1.2);
  p += side * position.x * core * HALO;
  vAcross = position.x * HALO;
  vAlong = along;
  vColor = iColor * sqrt(physical / core);
  gl_Position = projectionMatrix * vec4(p, 1.0);
  ${PIN_TO_FAR}
}`;

const BEAM_FRAGMENT = /* glsl */`
uniform float uGain;
varying float vAcross;
varying float vAlong;
varying vec3 vColor;
void main() {
  float core = exp(-vAcross * vAcross * 2.0);
  float halo = exp(-vAcross * vAcross * 0.35);
#ifdef SOLID
  if (core < 0.5 || max(vColor.r, max(vColor.g, vColor.b)) < 0.002) discard;
#endif
  float fall = 1.0 / (1.0 + vAlong * 0.0004);
  vec3 color = vColor * uGain * fall * (1.3 * core + 0.18 * halo);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

const GLOW_VERTEX = /* glsl */`
attribute vec3 iCenter;
attribute vec3 iColor;
attribute float iSize;
uniform float uPixel;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec4 c = viewMatrix * vec4(iCenter, 1.0);
  float d = max(-c.z, 0.05);
  c.xyz -= normalize(c.xyz) * min(0.4, d * 0.5);
  float size = max(iSize, d * uPixel * 3.0);
  c.xy += position.xy * size;
  vUv = position.xy;
  vColor = iColor * min(1.0, iSize / size + 0.25);
  gl_Position = projectionMatrix * c;
  ${PIN_TO_FAR}
}`;

const GLOW_FRAGMENT = /* glsl */`
uniform float uGain;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1.0) discard;
  float glow = exp(-r * 5.0) + 0.6 * exp(-r * 40.0);
  gl_FragColor = vec4(vColor * uGain * glow, 1.0);
  #include <colorspace_fragment>
}`;

function beamGeometry(count) {
  const geometry = new InstancedBufferGeometry();
  const positions = [], indices = [];
  for (let i = 0; i <= BEAM_SEGMENTS; i++) {
    const t = (i / BEAM_SEGMENTS) ** 2;
    positions.push(-1, 0, t, 1, 0, t);
    if (i) indices.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  for (const name of ['iStart', 'iEnd', 'iColor']) {
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  }
  geometry.instanceCount = count;
  return geometry;
}

function glowGeometry(count) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('iCenter', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('iColor', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('iSize', new InstancedBufferAttribute(new Float32Array(count), 1));
  geometry.instanceCount = count;
  return geometry;
}

const material = (vertexShader, fragmentShader, uniforms, solid) => new ShaderMaterial({
  vertexShader, fragmentShader, uniforms, transparent: true, blending: AdditiveBlending, side: DoubleSide,
  depthTest: true, depthWrite: solid, toneMapped: false, ...(solid && { defines: { SOLID: '' } }),
});

/** The beams and glows of one rack, for `count` fixtures, ready to add to a scene. */
export function createLaserBeams(count, { solid = false } = {}) {
  const uniforms = { uPixel: { value: 0.002 }, uGain: { value: 1 } };
  const beams = new Mesh(beamGeometry(count), material(BEAM_VERTEX, BEAM_FRAGMENT, uniforms, solid));
  const glows = new Mesh(glowGeometry(count * 2), material(GLOW_VERTEX, GLOW_FRAGMENT, uniforms, false));
  const group = new Group();
  group.name = 'illuminate-laser-beams';
  for (const mesh of [beams, glows]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    group.add(mesh);
  }
  group.visible = false;
  const attr = (mesh, name) => mesh.geometry.getAttribute(name);
  return {
    group,
    uniforms,
    count,
    setBeam(i, start, end, color) {
      attr(beams, 'iStart').array.set(start, i * 3);
      attr(beams, 'iEnd').array.set(end, i * 3);
      attr(beams, 'iColor').array.set(color, i * 3);
    },
    setGlow(i, center, size, color) {
      attr(glows, 'iCenter').array.set(center, i * 3);
      attr(glows, 'iColor').array.set(color, i * 3);
      attr(glows, 'iSize').array[i] = size;
    },
    commit() {
      for (const name of ['iStart', 'iEnd', 'iColor']) attr(beams, name).needsUpdate = true;
      for (const name of ['iCenter', 'iColor', 'iSize']) attr(glows, name).needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of [beams, glows]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

const DARK = [0, 0, 0];
const KEYS = { KeyX: 'power', KeyG: 'look', KeyT: 'aim' };

/**
 * The rack's HUD row, keys and per-frame update. `setVehicle(model)` arms it for a
 * model with a `laserRack`; `frame(...)` moves the beams with the car each frame.
 */
export function attachLaserRack(container, { scene, solid = false, signal, onChange } = {}) {
  const layout = laserRackLayout();
  const show = createLaserShow(layout);
  const beams = createLaserBeams(layout.fixtures.length, { solid });
  scene.add(beams.group);
  const colors = new Float32Array(layout.fixtures.length * 3);
  let rack, on = false, aimMode = 'forward', aim = aimFor('forward', 0), daylight = 1, last, clock = 0;
  const pointer = new Vector2(), ray = new Vector3(), eye = new Vector3();
  let pointerSeen = false;

  container.replaceChildren();
  const power = Object.assign(document.createElement('button'), { type: 'button', id: 'laser-power', title: 'Lasers (X)' });
  const lookCaption = Object.assign(document.createElement('label'), { htmlFor: 'laser-look', textContent: 'Look' });
  const look = Object.assign(document.createElement('select'), { id: 'laser-look', title: 'Wave Grid look (G cycles)' });
  for (const item of show.looks) look.add(new Option(item.label, `${item.kind}:${item.id}`));
  const aimCaption = Object.assign(document.createElement('label'), { htmlFor: 'laser-aim', textContent: 'Aim' });
  const aimSelect = Object.assign(document.createElement('select'), { id: 'laser-aim', title: 'Aim (T cycles)' });
  for (const { id, label } of LASER_AIMS) aimSelect.add(new Option(label, id));
  const title = Object.assign(document.createElement('strong'), { textContent: 'Illuminate rack ' });
  container.append(title, power, ' ', lookCaption, look, ' ', aimCaption, aimSelect);

  function apply() {
    power.textContent = `Lasers: ${on ? 'On' : 'Off'} (X)`;
    power.setAttribute('aria-pressed', String(on));
    look.value = show.look;
    aimSelect.value = aimMode;
    beams.group.visible = Boolean(rack && on);
  }
  const changed = () => {
    apply();
    onChange?.();
  };
  function setOn(value) {
    on = Boolean(rack) && Boolean(value);
    changed();
  }
  function setAim(mode) {
    if (!LASER_AIMS.some(({ id }) => id === mode)) throw new Error(`Unknown laser aim: ${mode}`);
    aimMode = mode;
    changed();
  }

  power.addEventListener('click', () => {
    setOn(!on);
    power.blur();
  }, { signal });
  look.addEventListener('change', () => {
    show.setLook(look.value);
    changed();
    look.blur();
  }, { signal });
  aimSelect.addEventListener('change', () => {
    setAim(aimSelect.value);
    aimSelect.blur();
  }, { signal });
  addEventListener('keydown', event => {
    if (container.hidden || event.repeat || event.metaKey || event.ctrlKey || event.altKey
      || event.target.closest?.('select, button, input, textarea')) return;
    const action = KEYS[event.code];
    if (!action) return;
    event.preventDefault();
    if (action === 'power') setOn(!on);
    else if (action === 'look') {
      show.cycle(event.shiftKey ? -1 : 1);
      changed();
    } else {
      const index = LASER_AIMS.findIndex(({ id }) => id === aimMode);
      setAim(LASER_AIMS[(index + (event.shiftKey ? -1 : 1) + LASER_AIMS.length) % LASER_AIMS.length].id);
    }
  }, { signal });
  // The game stops pointer events at the canvas, so the cursor is read on the way down.
  document.addEventListener('pointermove', event => {
    pointer.set(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
    pointerSeen = true;
  }, { capture: true, signal });
  apply();

  const bodyMatrix = new Matrix4(), inverse = new Matrix4(), rotation = new Quaternion();
  const origin = new Vector3(), dir = new Vector3(), end = new Vector3(), local = new Vector3(), center = new Vector3();

  function cursorAim(camera, surface, center) {
    if (!pointerSeen || aimMode !== 'cursor') return undefined;
    eye.setFromMatrixPosition(camera.matrixWorld);
    ray.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(eye).normalize();
    const { length } = traceBeam(eye.toArray(), ray.toArray(), surface);
    local.copy(ray).multiplyScalar(length).add(eye).applyMatrix4(inverse).sub(center);
    return aimToward(local.toArray());
  }

  return {
    get available() { return Boolean(rack); },
    get on() { return on; },
    get look() { return show.look; },
    get aim() { return aimMode; },
    show,
    setVehicle(model) {
      rack = model?.laserRack;
      if (!rack) on = false;
      apply();
    },
    setOn,
    toggle() { setOn(!on); },
    setLook(key) {
      show.setLook(key);
      changed();
    },
    setAim,
    setDaylight(value) { daylight = value; },
    /** Moves the beams with `body` (the car's sprung body) for this frame. */
    frame({ body, camera, surface, pixelHeight, now = performance.now(), visible = true }) {
      const dt = last === undefined ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      beams.group.visible = Boolean(rack && on && visible);
      if (!beams.group.visible) return false;
      clock += dt;
      show.step(dt);
      show.colors(colors);
      body.updateWorldMatrix(true, false);
      bodyMatrix.copy(body.matrixWorld);
      inverse.copy(bodyMatrix).invert();
      bodyMatrix.decompose(origin, rotation, end);
      center.set(0, 0, 0);
      for (const { position } of rack.mounts) center.add(local.fromArray(position));
      center.divideScalar(rack.mounts.length);
      aim = slewAim(aim, aimFor(aimMode, clock, cursorAim(camera, surface, center)), dt);
      const elements = camera.projectionMatrix.elements;
      beams.uniforms.uPixel.value = 2 / (Math.abs(elements[5]) * Math.max(1, pixelHeight));
      // Lasers read best at night; by day the beams fade to what haze would show.
      beams.uniforms.uGain.value = (solid ? 7 : 1.6) * (0.3 + 0.7 * (1 - daylight));
      rack.mounts.forEach((mount, i) => {
        const fixture = layout.fixtures[mount.index] ?? mount;
        origin.fromArray(mount.position).applyMatrix4(bodyMatrix);
        dir.fromArray(fixtureDirection(fixture, aim)).applyQuaternion(rotation).normalize();
        const { length, hit } = traceBeam(origin.toArray(), dir.toArray(), surface);
        end.copy(dir).multiplyScalar(length).add(origin);
        const color = colors.subarray(mount.index * 3, mount.index * 3 + 3);
        beams.setBeam(i, origin.toArray(), end.toArray(), color);
        beams.setGlow(i, origin.toArray(), 0.07, color);
        beams.setGlow(rack.mounts.length + i, end.toArray(), 0.6 + Math.min(length, 2000) * 0.004, hit ? color : DARK);
      });
      beams.commit();
      return true;
    },
    dispose() {
      beams.dispose();
    },
  };
}
