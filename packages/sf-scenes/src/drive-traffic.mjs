import { buildDriveRoadNetwork, driveLanePose, nextDriveEdge, streetRandom } from './drive-road-network.mjs';
import { CAR_TYPES } from './vehicles/car-asset.mjs';

export const TRAFFIC_CREW_COUNT = 3;
const separation = 9;

function shuffle(items, rng) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function createDriveTraffic({ seed, count, radius }) {
  const rng = streetRandom(seed, 'traffic');
  const crewRandom = streetRandom(seed, 'traffic-occupants');
  const passengerRandom = streetRandom(seed, 'passenger');
  const cars = [];
  let tiles, network, candidates = [], fleet = [];
  let cacheX = Infinity, cacheZ = Infinity;

  function setTiles(nextTiles) {
    tiles = nextTiles;
  }

  function update(x, z, elapsed, player) {
    if (tiles) {
      network = buildDriveRoadNetwork(tiles);
      tiles = undefined;
      cacheX = cacheZ = Infinity;
    }
    if (!network) return cars;
    for (let i = cars.length - 1; i >= 0; i--) {
      const car = cars[i];
      if (!network.edges.has(car.edge.id) || Math.hypot(car.x - x, car.z - z) > radius + 27) cars.splice(i, 1);
    }
    const seconds = Number.isFinite(elapsed) ? Math.max(0, Math.min(elapsed, 2)) : 0;
    const steps = Math.ceil(seconds * 10);
    for (let step = 0; step < steps; step++) {
      const dt = seconds / steps;
      for (let i = cars.length - 1; i >= 0; i--) {
        const car = cars[i];
        const edge = network.edges.get(car.edge.id);
        car.edge = edge;
        if (car.next && !network.edges.has(car.next.id)) car.next = undefined;
        car.next ??= nextDriveEdge(edge, network, rng);
        let speed = edge.speed * car.pace * (car.next && edge.dx * car.next.dx + edge.dz * car.next.dz < 0.5
          && edge.length - car.distance < 10 ? 0.57 : 1);
        for (const other of cars) {
          const gap = other.edge.id === edge.id ? other.distance - car.distance
            : other.edge.id === car.next?.id ? edge.length - car.distance + other.distance : -1;
          if (other !== car && gap > 0) speed = Math.min(speed, Math.max(0, gap - 5) * 1.25);
        }
        if (player) {
          const dx = player.x - car.x, dz = player.z - car.z;
          const ahead = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
          const beside = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
          if (ahead > 0 && Math.abs(beside) < 1.95) speed = Math.min(speed, Math.max(0, ahead - 5) * 1.25);
        }
        car.speed = speed;
        car.distance += speed * dt;
        while (car.distance >= car.edge.length && car.next) {
          car.distance -= car.edge.length;
          car.previous = car.edge;
          car.edge = network.edges.get(car.next.id);
          car.next = nextDriveEdge(car.edge, network, rng);
        }
        if (car.distance >= car.edge.length) cars.splice(i, 1);
        else Object.assign(car, driveLanePose(car.edge, car.distance, car.previous, car.next));
      }
    }

    if (cars.length >= count) return cars;
    if (Math.hypot(cacheX - x, cacheZ - z) > 15) {
      cacheX = x;
      cacheZ = z;
      candidates = [];
      for (const edge of network.edges.values()) {
        if (edge.length < 5) continue;
        const slots = Math.ceil(edge.length / 14);
        for (let i = 0; i < slots; i++) {
          const distance = edge.length * (i + 0.5) / slots;
          const pose = driveLanePose(edge, distance);
          const fromCamera = Math.hypot(pose.x - x, pose.z - z);
          if (fromCamera <= radius + 15) candidates.push({ edge, distance, ...pose });
        }
      }
      shuffle(candidates, rng);
    }
    for (const spawn of candidates) {
      const offset = Math.hypot(spawn.x - x, spawn.z - z);
      if (offset > radius || offset < 16
        || (player && Math.hypot(spawn.x - player.x, spawn.z - player.z) < 16)
        || cars.some(car => Math.hypot(spawn.x - car.x, spawn.z - car.z) < separation)) continue;
      if (!fleet.length) fleet = shuffle([...CAR_TYPES], rng);
      cars.push({ ...spawn, type: fleet.pop(), next: nextDriveEdge(spawn.edge, network, rng),
        pace: 0.85 + rng() * 0.3, crew: Math.floor(crewRandom() * TRAFFIC_CREW_COUNT) });
      if (cars.length >= count) break;
    }
    return cars;
  }
  function claim(car) {
    const index = cars.indexOf(car);
    if (index === -1) return false;
    cars.splice(index, 1);
    return true;
  }

  function laneAt(pose) {
    let best, score = Infinity;
    for (const edge of network?.edges.values() ?? []) {
      const start = driveLanePose(edge, 0);
      const distance = Math.max(0, Math.min(edge.length, (pose.x - start.x) * edge.dx + (pose.z - start.z) * edge.dz));
      const lane = driveLanePose(edge, distance);
      const gap = Math.hypot(lane.x - pose.x, lane.z - pose.z);
      const cost = gap + 4 * (1 - Math.cos(lane.yaw - pose.yaw));
      if (gap < 30 && cost < score) {
        best = { edge, distance, lane };
        score = cost;
      }
    }
    return best;
  }

  function createAutopilot(pose, surfaceAt) {
    let cursor = pose.edge && network?.edges.has(pose.edge.id) ? { ...pose } : undefined;
    let merge;
    const nextPassengerEdge = edge => nextDriveEdge(edge, network, passengerRandom, true);
    function advance(state, dt) {
      if (cursor && !network?.edges.has(cursor.edge.id)) cursor = undefined;
      if (!cursor) {
        const target = laneAt(state);
        if (!target) return { ...state, speed: 0 };
        cursor = target;
        merge = { from: state, time: 0, lane: target.lane,
          duration: Math.max(0.5, Math.hypot(target.lane.x - state.x, target.lane.z - state.z) / 2.5) };
      }
      if (merge) {
        merge.time += dt;
        const t = Math.min(1, merge.time / merge.duration);
        const { from, lane } = merge;
        const angle = Math.atan2(Math.sin(lane.yaw - from.yaw), Math.cos(lane.yaw - from.yaw));
        const x = from.x + (lane.x - from.x) * t, z = from.z + (lane.z - from.z) * t;
        if (t === 1) merge = undefined;
        return { ...state, x, z, yaw: from.yaw + angle * t, y: surfaceAt(x, z) ?? state.y, speed: 2.5 };
      }
      const edge = network.edges.get(cursor.edge.id);
      if (!cursor.next || !network.edges.has(cursor.next.id)) cursor.next = nextPassengerEdge(edge);
      const bend = cursor.next && edge.dx * cursor.next.dx + edge.dz * cursor.next.dz < 0.5;
      let speed = edge.speed * (bend && edge.length - cursor.distance < 10 ? 0.52 : 0.78);
      if (!cursor.next) speed = Math.min(speed, Math.max(0, edge.length - cursor.distance - 0.1) * 1.5);
      for (const other of cars) {
        const gap = other.edge.id === edge.id ? other.distance - cursor.distance
          : other.edge.id === cursor.next?.id ? edge.length - cursor.distance + other.distance : -1;
        if (gap > 0) speed = Math.min(speed, Math.max(0, gap - 5) * 1.25);
      }
      let distance = cursor.distance + dt * speed;
      if (distance >= edge.length && cursor.next) {
        distance -= edge.length;
        const next = network.edges.get(cursor.next.id);
        cursor = { edge: next, distance: 0, previous: edge, next: nextPassengerEdge(next) };
      }
      const nextPose = driveLanePose(cursor.edge, Math.min(distance, cursor.edge.length), cursor.previous, cursor.next);
      const y = surfaceAt(nextPose.x, nextPose.z);
      if (!Number.isFinite(y)) return { ...state, speed: 0 };
      cursor.distance = distance;
      return { ...state, ...nextPose, y, speed, steering: 0 };
    }
    return advance;
  }

  return { setTiles, update, get cars() { return cars; }, claim, createAutopilot };
}
