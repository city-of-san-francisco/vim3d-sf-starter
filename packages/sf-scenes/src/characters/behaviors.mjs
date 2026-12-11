const point = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
const TAU = 2 * Math.PI;

function walkingPath(points, speed) {
  if (!Array.isArray(points) || points.length < 2 || !points.every(point)) {
    throw new Error('A walking path needs at least two finite [x, z] points');
  }
  if (!Number.isFinite(speed) || speed <= 0) throw new Error('Walking speed must be positive');
  let length = 0;
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1];
    const dx = points[i][0] - x, dz = points[i][1] - z;
    const distance = Math.hypot(dx, dz);
    if (!distance) continue;
    segments.push({ x, z, dx, dz, start: length, distance });
    length += distance;
  }
  if (!length || !Number.isFinite(length)) throw new Error('Walking path must have finite nonzero length');

  const sample = seconds => {
    const travel = seconds * speed;
    const cycle = travel % (2 * length);
    const reverse = cycle >= length;
    const progress = reverse ? 2 * length - cycle : cycle;
    const segment = reverse
      ? segments.findLast(s => progress > s.start) ?? segments[0]
      : segments.find(s => progress < s.start + s.distance) ?? segments.at(-1);
    const { x, z, dx, dz, start, distance } = segment;
    const t = (progress - start) / distance;
    const swing = Math.cos(travel * TAU / 1.25);
    return {
      position: [x + t * dx, z + t * dz],
      yawDeg: Math.atan2(dx, dz) * 180 / Math.PI + (reverse ? 180 : 0),
      pose: 'walk',
      poseOverrides: {
        shoulderL: [-22 * swing, 0, 8], shoulderR: [22 * swing, 0, -8],
        hipL: [22 * swing, 0, 2], hipR: [-22 * swing, 0, -2],
        kneeL: [8 + 16 * Math.max(0, swing), 0, 0], kneeR: [8 + 16 * Math.max(0, -swing), 0, 0],
      },
    };
  };
  sample.motion = {
    duration: 2 * length / speed,
    gaitDuration: 1.25 / speed,
    turns: [...segments.map(s => s.start), length, ...segments.map(s => 2 * length - s.start).reverse()]
      .map(distance => distance / speed),
  };
  return sample;
}

export const CHARACTER_BEHAVIORS = Object.freeze({
  idle: () => () => ({ pose: 'idle' }),
  sit: () => () => ({ pose: 'sit' }),
  'walk-path': ({ position }, { path = [position, [position[0], position[1] + 4]], speed = 1.25 }) =>
    walkingPath(path, speed),
  wander: ({ position, random }, { radius = 3, speed = 0.85 }) => {
    if (!Number.isFinite(radius) || radius <= 0) throw new Error('Wander radius must be positive');
    const path = [position, ...Array.from({ length: 5 }, () => {
      const angle = random() * TAU, distance = Math.sqrt(random()) * radius;
      return [position[0] + Math.sin(angle) * distance, position[1] + Math.cos(angle) * distance];
    })];
    return walkingPath(path, speed);
  },
});

export function createCharacterBehavior(behavior, context, behaviors = {}) {
  const { type, ...options } = typeof behavior === 'string' ? { type: behavior } : behavior;
  const factory = Object.hasOwn(behaviors, type) ? behaviors[type]
    : Object.hasOwn(CHARACTER_BEHAVIORS, type) ? CHARACTER_BEHAVIORS[type] : undefined;
  if (typeof factory !== 'function') throw new Error(`Unknown character behavior: ${type}`);
  return factory(context, options);
}
