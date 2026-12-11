import { createMeshGeometry } from '@vim3d/threejs/esm/geometry.js';
import { Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCarLamps, lampGlowColor, lampIntensity, lampRole } from './car-lights.mjs';

export function carGeometryBatches({ meshes }) {
  const parts = new Map();
  for (const { name, geometry: { positions, indices }, color, opacity = 1 } of meshes) {
    const part = createMeshGeometry(positions, indices);
    const tint = new Color(color);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const lamp = lampRole(name, opacity);
    const key = `${opacity}:${lamp ?? ''}`;
    if (!parts.has(key)) parts.set(key, { opacity, lamp, list: [] });
    parts.get(key).list.push(part);
  }
  return Array.from(parts.values(), ({ opacity, lamp, list }) => {
    const geometry = mergeGeometries(list);
    for (const part of list) part.dispose();
    return { geometry, opacity, ...(lamp && { lamp }) };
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
  const root = new Group(), body = new Group();
  const lights = lamps ? createCarLamps() : undefined;
  let levels = { headlights: false, interior: false };
  root.add(body);
  if (lights) root.add(lights.group);
  function clear() {
    for (const mesh of body.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    body.clear();
  }
  function setLights(next) {
    levels = next;
    for (const mesh of body.children) setLampMaterial(mesh.material, mesh.userData.lamp, levels);
    lights?.set(levels);
  }
  function sync() {
    const batches = carGeometryBatches(asset.model);
    clear();
    for (const { geometry, opacity, lamp } of batches) {
      const mesh = new Mesh(geometry, carMaterial(opacity, lamp));
      mesh.userData.lamp = lamp;
      body.add(mesh);
    }
    lights?.fit(asset.model);
    setLights(levels);
  }
  sync();
  return {
    root, sync, setLights,
    get lights() { return levels; },
    dispose() {
      clear();
      lights?.dispose();
    },
  };
}
