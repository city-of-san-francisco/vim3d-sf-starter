export const CAR_DOOR_SIDES = { driver: 1, passenger: -1 };

export function carDoorLayout({ body, rideHeightM }) {
  const { cabin, lengthM, widthM, clearanceM, beltM, windows } = body;
  const front = (cabin.frontBase - 0.5) * lengthM;
  const rear = (cabin.rearBase - 0.5) * lengthM;
  const depth = windows === 'open' ? (front - rear) : Math.min(1.46, (front - rear) * 0.8);
  const bottom = clearanceM + (beltM - clearanceM) * 0.36 + rideHeightM;
  return Object.fromEntries(Object.entries(CAR_DOOR_SIDES).map(([id, side]) => {
    const hinge = [side * widthM * 0.49, bottom, front - 0.04];
    return [id, { side, hinge, rear: front - depth + 0.04 }];
  }));
}

function splitPolygon(polygon, signedDistance) {
  const inside = [], outside = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = signedDistance(a), db = signedDistance(b);
    (da >= 0 ? inside : outside).push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const cross = a.map((value, axis) => value + (b[axis] - value) * da / (da - db));
      inside.push(cross);
      outside.push(cross);
    } else if (da === 0) outside.push(a);
  }
  return [inside, outside];
}

export function partitionCarDoors(mesh, spec, layout) {
  const { widthM, heightM, roofInset, beltM } = spec.body;
  const belt = beltM + spec.rideHeightM;
  const roof = heightM + spec.rideHeightM;
  const cuts = Object.entries(layout).map(([id, { side, hinge: [, bottom, front], rear }]) => [
    `door-${id}`, [
      ([x, y]) => side * x - widthM * (0.39 + (0.39 * roofInset - 0.39) * Math.max(0, (y - belt) / (roof - belt || 1))),
      ([, y]) => y - bottom,
      ([, y]) => roof - 0.04 - y,
      ([, , z]) => z - rear,
      ([, y, z]) => front - Math.max(0, y - belt) * 0.55 - z,
    ],
  ]);
  const chunks = new Map();
  function emit(part, polygon) {
    if (polygon.length < 3) return;
    if (!chunks.has(part)) chunks.set(part, { primitive: 'mesh', positions: [], indices: [] });
    const { positions, indices } = chunks.get(part);
    const start = positions.length / 3;
    for (const vertex of polygon) positions.push(...vertex);
    for (let i = 1; i < polygon.length - 1; i++) indices.push(start, start + i, start + i + 1);
  }
  const vertex = index => mesh.positions.slice(index * 3, index * 3 + 3);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    let fixed = [[vertex(mesh.indices[i]), vertex(mesh.indices[i + 1]), vertex(mesh.indices[i + 2])]];
    for (const [part, planes] of cuts) {
      const remaining = [];
      for (let candidate of fixed) {
        if (planes.some(plane => candidate.every(point => plane(point) < 0))) {
          remaining.push(candidate);
          continue;
        }
        for (const plane of planes) {
          const [inside, outside] = splitPolygon(candidate, plane);
          if (outside.length >= 3 && candidate.some(point => plane(point) < 0)) remaining.push(outside);
          candidate = inside;
          if (candidate.length < 3) break;
        }
        emit(part, candidate);
      }
      fixed = remaining;
    }
    for (const polygon of fixed) emit('body', polygon);
  }
  return chunks;
}
