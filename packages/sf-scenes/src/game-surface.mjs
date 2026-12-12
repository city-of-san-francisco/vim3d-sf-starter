import { Raycaster, Vector3 } from 'three';

export function citySurface(adapter, { roadOnly = false } = {}) {
  const ground = adapter.getObject('/obj/district-ground');
  if (!ground) throw new Error('No district ground surface in the scene');
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 2000);
  return (x, z) => {
    ray.ray.origin.set(x, 1000, z);
    const groundHit = ray.intersectObject(ground, true)[0];
    if (!groundHit) return undefined;
    let y = roadOnly ? -Infinity : groundHit.point.y;
    adapter.scene.traverseVisible(object => {
      if (!/(?:^|\/)street-.*--seg-\d+(?:--\d+)?$/.test(object.name)) return;
      object.updateWorldMatrix(true, true);
      const roadHit = ray.intersectObject(object, true)[0];
      if (roadHit) y = Math.max(y, roadHit.point.y);
    });
    return Number.isFinite(y) ? y + 0.06 : undefined;
  };
}
