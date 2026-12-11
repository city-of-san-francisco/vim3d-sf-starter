import { DynamicDrawUsage, Group, InstancedMesh, Object3D } from 'three';
import { createDriveTraffic, TRAFFIC_CREW_COUNT } from './drive-traffic.mjs';
import { CarAsset, CAR_TYPES } from './vehicles/car-asset.mjs';
import { carLightLevels } from './vehicles/car-lights.mjs';
import { carGeometryBatches, carMaterial, setLampMaterial } from './vehicles/car-visual.mjs';

export function createDriveTrafficView(scene, options, surfaceAt) {
  const traffic = createDriveTraffic(options);
  const root = new Group(), prototype = new Object3D();
  root.name = 'city-traffic';
  prototype.rotation.order = 'YXZ';
  scene.add(root);
  const batches = new Map(), materials = new Map(), counts = new Map();
  // Traffic drives with its cabin lights off, like real cars.
  const lightsFor = daylight => carLightLevels({ interior: 'off' }, daylight);
  let levels = lightsFor(1);

  function buildBatch(type, crew) {
    const key = `${type}-crew-${crew + 1}`;
    const { model } = new CarAsset({ type, blobShadow: false, seed: `${options.seed}:${type}:${crew}` });
    const instances = carGeometryBatches(model).map(({ geometry, opacity, lamp }) => {
      const materialKey = `${opacity}:${lamp ?? ''}`;
      if (!materials.has(materialKey)) {
        const material = carMaterial(opacity, lamp);
        setLampMaterial(material, lamp, levels);
        materials.set(materialKey, material);
      }
      const mesh = new InstancedMesh(geometry, materials.get(materialKey), options.count);
      mesh.name = lamp ? `${key}--${lamp}` : opacity < 1 ? `${key}--glass` : key;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      root.add(mesh);
      return mesh;
    });
    batches.set(key, { instances, wheelbase: model.spec.body.wheelbaseM, track: model.spec.body.widthM * 0.8 });
  }
  for (const type of CAR_TYPES) {
    for (let crew = 0; crew < TRAFFIC_CREW_COUNT; crew++) buildBatch(type, crew);
  }

  return {
    setTiles: traffic.setTiles,
    setDaylight(daylight) {
      levels = lightsFor(daylight);
      for (const [key, material] of materials) setLampMaterial(material, key.split(':')[1] || undefined, levels);
    },
    update(x, z, elapsed, player) {
      const cars = traffic.update(x, z, elapsed, player);
      counts.clear();
      for (const car of cars) {
        const key = `${car.type}-crew-${car.crew + 1}`;
        const { instances, wheelbase, track } = batches.get(key);
        const index = counts.get(key) ?? 0;
        counts.set(key, index + 1);
        const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
        const center = surfaceAt(car.x, car.z) ?? 0;
        const contact = (u, v) => surfaceAt(car.x + u * c + v * s, car.z - u * s + v * c) ?? center;
        const fl = contact(track / 2, wheelbase / 2), fr = contact(-track / 2, wheelbase / 2);
        const rl = contact(track / 2, -wheelbase / 2), rr = contact(-track / 2, -wheelbase / 2);
        const front = (fl + fr) / 2, rear = (rl + rr) / 2;
        const y = Math.max(center, (front + rear) / 2 + Math.abs(fl - fr - rl + rr) / 4);
        prototype.position.set(car.x, y, car.z);
        prototype.rotation.set(-Math.atan2(front - rear, wheelbase), car.yaw,
          Math.atan2((fl + rl - fr - rr) / 2, track));
        prototype.updateMatrix();
        for (const mesh of instances) mesh.setMatrixAt(index, prototype.matrix);
      }
      for (const [key, { instances }] of batches) for (const mesh of instances) {
        mesh.count = counts.get(key) ?? 0;
        if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      root.removeFromParent();
      for (const mesh of root.children) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      for (const material of materials.values()) material.dispose();
      root.clear();
    },
  };
}
