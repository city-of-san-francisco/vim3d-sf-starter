import { DynamicDrawUsage, Group, InstancedMesh, Object3D } from 'three';
import { createDriveTraffic } from './drive-traffic.mjs';
import { CarAsset } from './vehicles/car-asset.mjs';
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

  function getBatch(type) {
    if (batches.has(type)) return batches.get(type);
    const { model } = new CarAsset({ type, blobShadow: false });
    const instances = carGeometryBatches(model).map(({ geometry, opacity, lamp }) => {
      const key = `${opacity}:${lamp ?? ''}`;
      if (!materials.has(key)) {
        const material = carMaterial(opacity, lamp);
        setLampMaterial(material, lamp, levels);
        materials.set(key, material);
      }
      const mesh = new InstancedMesh(geometry, materials.get(key), options.count);
      mesh.name = lamp ? `${type}--${lamp}` : opacity < 1 ? `${type}--glass` : type;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      root.add(mesh);
      return mesh;
    });
    const batch = { instances, wheelbase: model.spec.body.wheelbaseM, track: model.spec.body.widthM * 0.8 };
    batches.set(type, batch);
    return batch;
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
        const { instances, wheelbase, track } = getBatch(car.type);
        const index = counts.get(car.type) ?? 0;
        counts.set(car.type, index + 1);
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
      for (const [type, { instances }] of batches) for (const mesh of instances) {
        mesh.count = counts.get(type) ?? 0;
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
