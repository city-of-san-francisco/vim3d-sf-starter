import { random } from './victorian/grammar.mjs';

const nodeKey = (x, z) => `${Math.round(x * 4)}/${Math.round(z * 4)}`;
const lerp = (a, b, t) => a + (b - a) * t;
const laneOffset = 1.95;

export function streetRandom(seed, key) {
  let hash = seed;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return random(hash);
}

export function buildDriveRoadNetwork(tiles) {
  const edges = new Map(), outgoing = new Map(), nodes = new Map();
  const node = ([x, z]) => {
    const id = nodeKey(x, z);
    if (!nodes.has(id)) nodes.set(id, { id, x, z });
    return nodes.get(id);
  };
  function add(from, to, speed) {
    const id = `${from.id}>${to.id}`;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length < 0.01 || edges.has(id)) return;
    const dx = (to.x - from.x) / length, dz = (to.z - from.z) / length;
    const edge = { id, from, to, length, dx, dz, speed, yaw: Math.atan2(dx, dz) };
    edges.set(id, edge);
    if (!outgoing.has(from.id)) outgoing.set(from.id, []);
    outgoing.get(from.id).push(edge);
  }
  for (const { roads } of tiles) for (const { points, direction, streetClass } of roads) {
    const speed = Number(streetClass) <= 3 ? 11 : 8.5;
    for (let i = 1; i < points.length; i++) {
      const a = node(points[i - 1]), b = node(points[i]);
      if (direction !== 'T') add(a, b, speed);
      if (direction !== 'F') add(b, a, speed);
    }
  }
  for (const list of outgoing.values()) list.sort((a, b) => a.id.localeCompare(b.id));
  return { edges, outgoing };
}

export function nextDriveEdge(edge, network, rng, allowUTurn = false) {
  const outgoing = network.outgoing.get(edge.to.id);
  const choices = outgoing?.filter(next => next.to.id !== edge.from.id);
  if (!choices?.length) return allowUTurn ? outgoing?.find(next => next.to.id === edge.from.id) : undefined;
  const straight = choices.find(next => next.dx * edge.dx + next.dz * edge.dz > 0.9);
  if (straight && rng() < 0.64) return straight;
  return choices[Math.floor(rng() * choices.length)];
}

function lanePoint(edge, distance) {
  return [edge.from.x + edge.dx * distance - edge.dz * laneOffset,
    edge.from.z + edge.dz * distance + edge.dx * laneOffset];
}

export function driveLanePose(edge, distance, previous, next) {
  let [x, z] = lanePoint(edge, distance);
  let yaw = edge.yaw;
  const incoming = previous && distance < Math.min(4, edge.length / 2);
  const outgoing = next && edge.length - distance < Math.min(4, edge.length / 2);
  if (incoming || outgoing) {
    const a = incoming ? previous : edge, b = incoming ? edge : next;
    const trimA = Math.min(4, a.length / 2), trimB = Math.min(4, b.length / 2);
    const t = (incoming ? trimA + distance : distance - (edge.length - trimA)) / (trimA + trimB);
    const [ax, az] = lanePoint(a, a.length - trimA);
    const [bx, bz] = lanePoint(b, trimB);
    const [cx, cz] = lanePoint(a, a.length);
    const [dx, dz] = lanePoint(b, 0);
    const mx = (cx + dx) / 2, mz = (cz + dz) / 2;
    const px = lerp(ax, mx, t), pz = lerp(az, mz, t);
    const qx = lerp(mx, bx, t), qz = lerp(mz, bz, t);
    x = lerp(px, qx, t);
    z = lerp(pz, qz, t);
    yaw = Math.atan2(qx - px, qz - pz);
  }
  return { x, z, yaw };
}
