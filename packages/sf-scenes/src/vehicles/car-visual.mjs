import { createMeshGeometry } from '@vim3d/threejs/esm/geometry.js';
import { Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCarLamps, lampGlowColor, lampIntensity, lampRole } from './car-lights.mjs';

export function carGeometryBatches({ meshes }) {
  const parts = new Map();
  for (const { name, part: motion = 'body', geometry: { positions, indices }, color, opacity = 1 } of meshes) {
    const part = createMeshGeometry(positions, indices);
    const tint = new Color(color);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const lamp = lampRole(name, opacity);
    const key = `${motion}:${opacity}:${lamp ?? ''}`;
    if (!parts.has(key)) parts.set(key, { motion, opacity, lamp, list: [] });
    parts.get(key).list.push(part);
  }
  return Array.from(parts.values(), ({ motion, opacity, lamp, list }) => {
    const geometry = mergeGeometries(list);
    for (const part of list) part.dispose();
    return { geometry, motion, opacity, ...(lamp && { lamp }) };
  });
}

export const carMaterial = (opacity, lamp) => new MeshStandardMaterial({
  vertexColors: true, roughness: 0.85, opacity, transparent: opacity < 1, depthWrite: opacity === 1,
  ...(lamp && { emissive: lampGlowColor(lamp), emissiveIntensity: 0 }),
});

export function setLampMaterial(material, lamp, levels) {
  if (lamp) material.emissiveIntensity = lampIntensity(lamp, levels);
}

export function createCarVisual(asset, { lamps = true } = {}) {
  const root = new Group(), body = new Group(), grounded = new Group();
  const lights = lamps ? createCarLamps() : undefined;
  let levels = { headlights: false, interior: false };
  body.name = 'sprung-body';
  grounded.name = 'grounded-parts';
  root.add(body, grounded);
  if (lights) body.add(lights.group);
  let suspension;
  function clear() {
    for (const mesh of [...body.children, ...grounded.children].filter(object => object.isMesh)) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
  }
  function setLights(next) {
    levels = next;
    for (const mesh of body.children) setLampMaterial(mesh.material, mesh.userData.lamp, levels);
    lights?.set(levels);
  }
  function sync() {
    const batches = carGeometryBatches(asset.model);
    clear();
    suspension = asset.createSuspension();
    body.position.y = 0;
    body.rotation.set(0, 0, 0);
    for (const { geometry, motion, opacity, lamp } of batches) {
      const mesh = new Mesh(geometry, carMaterial(opacity, lamp));
      mesh.userData.lamp = lamp;
      (motion === 'body' ? body : grounded).add(mesh);
    }
    lights?.fit(asset.model);
    setLights(levels);
  }
  sync();
  return {
    root, sync, setLights,
    resetSuspension() { suspension.reset(); },
    updateSuspension(target, elapsed) {
      const pose = suspension.update(target, elapsed);
      const y = pose.y - target.y, pitch = pose.pitch - target.pitch, roll = pose.roll - target.roll;
      const changed = body.position.y !== y || body.rotation.x !== pitch || body.rotation.z !== roll;
      body.position.y = y;
      body.rotation.set(pitch, 0, roll, 'YXZ');
      return changed;
    },
    get lights() { return levels; },
    dispose() {
      clear();
      lights?.dispose();
    },
  };
}
