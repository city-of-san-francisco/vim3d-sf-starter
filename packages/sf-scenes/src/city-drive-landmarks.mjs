import { createExtrudeGeometry, createMeshGeometry } from '@constructive-3d/threejs/esm/geometry.js';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import goldenGate from '../districts/golden-gate-bridge.fbp.json' with { type: 'json' };
import { bridgeModel } from './bridges.mjs';
import { cityDriveOrigin } from './city-drive-config.mjs';
import { localProjection, scanline } from './geometry.mjs';
import { salesforceTowerAnchor, salesforceTowerModel, transamericaPyramidAnchor, transamericaPyramidModel } from './skyline-landmarks.mjs';
import { groundTopM } from './surface.mjs';
import { sutroTowerAnchor, sutroTowerMeshes } from './sutro-tower.mjs';

const projection = localProjection(cityDriveOrigin);
const project = coordinate => projection.scene(projection.eastNorth(coordinate));
const { props } = goldenGate.nodes.find(({ type }) => type === 'gen:bridge');
const bridge = props.find(({ name }) => name === 'options').value;
const bridgeSpan = bridge.sections.map(({ start, end }) => [project(start), project(end)]);

function bridgeParts(near) {
  const options = near ? bridge : { ...bridge, cableWidthM: 3.5, hangerSpacingM: 160,
    sections: bridge.sections.map(({ road, towerLegTiers, ...section }) => section) };
  return bridgeModel(cityDriveOrigin, options).meshes;
}

function skylineTower(id, anchor, radius, width, depth, build) {
  const [x, z] = project(anchor);
  const footprint = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [u * width / 2, v * depth / 2]);
  return {
    id, anchor, x, z, radius, detail: 650, baseM: 0,
    build: near => build({ rings: [footprint], base: 0, heightScale: 1, lod: near ? 3 : 0 }).parts,
  };
}

const skyline = [
  skylineTower('salesforce-tower', salesforceTowerAnchor, 8000, 53, 58, salesforceTowerModel),
  skylineTower('transamerica-pyramid', transamericaPyramidAnchor, 6500, 48, 48, transamericaPyramidModel),
];
const [sutroX, sutroZ] = project(sutroTowerAnchor);
export const cityDriveLandmarkSpecs = [
  { id: 'golden-gate-bridge', spans: bridgeSpan, radius: 8000, detail: 1000, baseM: 0, build: bridgeParts },
  { id: 'sutro-tower', x: sutroX, z: sutroZ, radius: 8000, detail: 800, baseM: 254,
    build: near => sutroTowerMeshes({ distant: !near }), offset: -groundTopM },
  ...skyline,
];

export function isStreamedLandmarkFootprint(rings) {
  return skyline.some(({ anchor: [lon, lat] }) =>
    scanline(rings, lat).some(([west, east]) => west <= lon && lon <= east));
}

function distanceToSegment(x, z, [[ax, az], [bx, bz]]) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

function model(parts) {
  const group = new Group();
  const beacons = [];
  for (const { geometry, name, suffix, color, roughness, metalness, emission } of parts) {
    const { primitive, footprint, height, base, positions, indices, normals, smooth } = geometry;
    const buffer = primitive === 'extrude' ? createExtrudeGeometry(footprint, height, base)
      : createMeshGeometry(positions, indices, undefined, normals, smooth);
    const pulse = emission?.speedHz !== undefined;
    const material = new MeshStandardMaterial({ color: pulse ? '#160603' : color, roughness: roughness ?? 0.9, metalness: metalness ?? 0,
      ...(emission && { emissive: emission.color ?? color, emissiveIntensity: emission.strength }) });
    if (pulse) beacons.push({ material, ...emission });
    const mesh = new Mesh(buffer, material);
    mesh.name = name ?? suffix;
    group.add(mesh);
  }
  return { group, beacons };
}

export function createCityDriveLandmarks(scene, { localHeight, horizonHeight, seaLevel, flat, specs = cityDriveLandmarkSpecs }) {
  const group = new Group();
  group.name = 'city-drive-landmarks';
  group.userData.constructive3dHelper = true;
  scene.add(group);
  const landmarks = specs.map(spec => {
    const root = new Group();
    root.name = spec.id;
    root.visible = false;
    group.add(root);
    return { root, spec, levels: new Map() };
  });
  return {
    update(x, z, elapsed) {
      for (const { root, spec, levels } of landmarks) {
        const { spans, radius, detail, baseM, offset = 0, build } = spec;
        const distance = spans ? Math.min(...spans.map(span => distanceToSegment(x, z, span)))
          : Math.hypot(x - spec.x, z - spec.z);
        root.visible = distance <= radius;
        if (!root.visible) continue;
        const near = distance <= detail;
        if (!levels.has(near)) {
          const level = model(build(near));
          level.group.name = near ? 'detail' : 'distant';
          levels.set(near, level);
        }
        const { group: level, beacons } = levels.get(near);
        if (level.parent !== root) {
          root.clear();
          root.add(level);
        }
        if (elapsed !== undefined) for (const { material, strength, phase, speedHz } of beacons) {
          const pulse = 0.5 + 0.5 * Math.cos(2 * Math.PI * (phase - elapsed * speedHz));
          material.emissiveIntensity = strength + 11.5 * pulse ** 3;
        }
        const sea = seaLevel();
        const y = spans ? sea : localHeight(spec.x, spec.z) ?? horizonHeight(spec.x, spec.z) ?? (flat ? 0 : sea + baseM);
        root.position.set(spec.x ?? 0, y + offset, spec.z ?? 0);
      }
    },
    dispose() {
      group.removeFromParent();
      for (const { levels } of landmarks) for (const { group } of levels.values()) {
        for (const mesh of group.children) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      }
    },
  };
}
