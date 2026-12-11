import { createMeshGeometry } from '@vim3d/threejs/esm/geometry.js';
import { Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function carGeometryBatches({ meshes }) {
  const parts = new Map();
  for (const { geometry: { positions, indices }, color, opacity = 1 } of meshes) {
    const part = createMeshGeometry(positions, indices);
    const tint = new Color(color);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    if (!parts.has(opacity)) parts.set(opacity, []);
    parts.get(opacity).push(part);
  }
  return Array.from(parts, ([opacity, list]) => {
    const geometry = mergeGeometries(list);
    for (const part of list) part.dispose();
    return { geometry, opacity };
  });
}

export const carMaterial = opacity => new MeshStandardMaterial({
  vertexColors: true, roughness: 0.85, opacity, transparent: opacity < 1, depthWrite: opacity === 1,
});

export function createCarVisual(asset) {
  const root = new Group();
  function dispose() {
    for (const mesh of root.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    root.clear();
  }
  function sync() {
    const batches = carGeometryBatches(asset.model);
    dispose();
    for (const { geometry, opacity } of batches) root.add(new Mesh(geometry, carMaterial(opacity)));
  }
  sync();
  return { root, sync, dispose };
}
