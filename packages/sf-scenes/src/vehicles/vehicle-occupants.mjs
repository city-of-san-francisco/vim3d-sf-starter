import { CharacterAsset } from '../characters/character-asset.mjs';
import { applyMat4, mat4FromTRS, mat4Multiply } from '../characters/mesh.mjs';
import { seededRandom } from '../characters/seed.mjs';
import { geometryBounds } from '../meshes.mjs';

const frontRow = [['driver', 1, 0], ['front-passenger', -1, 0]];
const rearRow = [['rear-left', 1, 1], ['rear-right', -1, 1]];
const seating = {
  convertible: frontRow,
  sedan: [...frontRow, ...rearRow],
  lowrider: [...frontRow, ...rearRow],
  muscle: [...frontRow, ...rearRow],
  van: frontRow,
  'high-roof-cargo-van': frontRow,
  'electric-crossover': [...frontRow, ...rearRow],
  'electric-hatchback': [...frontRow, ...rearRow],
  'robotaxi-shuttle': [
    ['front-left', 1, 0, 180], ['front-right', -1, 0, 180], ...rearRow,
  ],
};

export function vehicleSeatLayout(body, style, lift) {
  if (body.kind !== 'car') return [];
  if (body.seats) return body.seats;
  const { rearBase, rearTop, frontBase, frontTop } = body.cabin;
  const belt = body.beltM + lift;
  const open = body.windows === 'open';
  const floor = Math.max(0.06, body.clearanceM + lift);
  const front = open ? rearBase + (frontBase - rearBase) * 0.45 + 0.045 / body.lengthM
    : frontTop - Math.min(0.09, (frontTop - rearTop) * 0.21);
  const rear = rearTop + Math.min(0.06, (frontTop - rearTop) * 0.2);
  const y = open ? floor + (belt - floor) * 0.39 + 0.17 : belt - 0.24;
  return (seating[style] ?? frontRow).map(([id, side, row, yawDeg = 0]) => ({
    id, driver: id === 'driver', yawDeg,
    position: [side * body.widthM * 0.225, y, ((row ? rear : front) - 0.5) * body.lengthM],
  }));
}

const drivingPose = {
  head: [0, 0, 0], shoulderL: [-52, 0, 4], shoulderR: [-52, 0, -4],
  elbowL: [-29, 0, 0], elbowR: [-29, 0, 0],
};

export function buildVehicleOccupants(spec, world, foundation, groundY) {
  if (!spec.occupants || !spec.seats.length) return { occupants: [], meshes: [] };
  const seed = spec.seed ?? `${spec.id}:${spec.position.join(',')}`;
  const random = seededRandom(`passengers:${seed}`);
  const driver = spec.driverless ? undefined : spec.seats.find(seat => seat.driver);
  const passengers = spec.seats.filter(seat => !seat.driver);
  const selected = driver ? [driver] : [];
  const count = Math.floor(random() * (passengers.length + 1));
  for (let i = 0; i < count; i++) {
    selected.push(...passengers.splice(Math.floor(random() * passengers.length), 1));
  }

  const occupants = [], meshes = [];
  for (const seat of selected) {
    const id = `${spec.id}-${seat.id}`;
    const character = new CharacterAsset({
      id, seed: `${seed}:${seat.id}`, behavior: 'sit',
      ...(seat.driver && { poseOverrides: drivingPose }),
    }).modelAt();
    const [x, y, z] = seat.position;
    const open = spec.body.windows === 'open';
    const top = spec.body.heightM + spec.rideHeightM - 0.035;
    const floor = groundY + 0.025;
    const height = character.stats.bounds.max[1];
    const scaleY = open ? 1 : Math.min(1, (top - floor) / height);
    const base = y - character.anchors.hipY * scaleY;
    const local = mat4FromTRS({
      translate: [x, Math.max(floor, Math.min(base, open ? Infinity : top - height * scaleY)), z],
      rotate: [0, seat.yawDeg ?? 0, 0],
      scale: [1, scaleY, 1],
    });
    const transform = mat4Multiply(world, local);
    occupants.push({ id, seat: seat.id, role: seat.driver ? 'driver' : 'passenger' });
    for (const { material, tint, ...mesh } of character.meshes) {
      const geometry = applyMat4(mesh.geometry, transform);
      const boundsMeters = geometryBounds(geometry);
      const [cx, cy, cz] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
      const name = `${id}--npc-${mesh.name.slice(id.length + 2)}`;
      meshes.push({ ...mesh, name, roughness: Math.max(0.5, mesh.roughness),
        geometry, boundsMeters, center: [cx, cz], centerY: cy, foundation });
    }
  }
  return { occupants, meshes };
}
