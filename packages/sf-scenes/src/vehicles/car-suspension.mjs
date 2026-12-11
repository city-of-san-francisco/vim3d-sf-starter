export function resolveCarSuspension(body, overrides) {
  const van = body.windows === 'panel' || body.windows === 'cargo';
  const spec = {
    stiffness: van ? 100 : 144,
    dampingRatio: 0.9,
    travelM: van ? 0.085 : 0.065,
    tiltRadians: van ? 0.04 : 0.03,
    ...body.suspension,
    ...overrides,
  };
  for (const key of ['stiffness', 'dampingRatio', 'travelM', 'tiltRadians']) {
    const value = spec[key];
    if (!Number.isFinite(value) || value < 0 || (key === 'stiffness' && value === 0)
      || (key === 'dampingRatio' && (value < 0.7 || value > 1))) {
      throw new Error(`Invalid car suspension ${key}: ${value}`);
    }
  }
  return spec;
}

export function createCarSuspension({ stiffness, dampingRatio, travelM, tiltRadians }, scale = 1) {
  const frequency = Math.sqrt(stiffness);
  const decay = frequency * dampingRatio;
  const oscillation = frequency * Math.sqrt(1 - dampingRatio ** 2);
  const axes = ['y', 'pitch', 'roll'];
  const limits = [travelM * scale, tiltRadians, tiltRadians];
  const position = { y: 0, pitch: 0, roll: 0 };
  const previousTarget = { ...position };
  const velocity = [0, 0, 0];
  let initialized = false;

  return {
    reset() { initialized = false; },
    update(target, elapsed) {
      if (!initialized) {
        Object.assign(position, target);
        Object.assign(previousTarget, target);
        velocity.fill(0);
        initialized = true;
        return position;
      }
      const seconds = Number.isFinite(elapsed) ? Math.max(0, Math.min(elapsed, 2)) : 0;
      const movingTarget = axes.some(axis => previousTarget[axis] !== target[axis]);
      const steps = movingTarget ? Math.max(1, Math.ceil(seconds * 60)) : 1;
      const dt = seconds / steps;
      const fade = Math.exp(-decay * dt);
      const cos = Math.cos(oscillation * dt);
      const sinOverFrequency = oscillation ? Math.sin(oscillation * dt) / oscillation : dt;
      for (let i = 0; i < axes.length; i++) {
        const axis = axes[i], start = previousTarget[axis], end = target[axis], limit = limits[i];
        let value = position[axis], speed = velocity[i];
        for (let step = 1; step <= steps; step++) {
          const goal = step === steps ? end : start + (end - start) * (step / steps);
          const displacement = value - goal;
          const next = fade * (displacement * cos + (speed + decay * displacement) * sinOverFrequency);
          const bounded = Math.max(-limit, Math.min(limit, next));
          if (Math.abs(bounded) < 1e-6 && Math.abs(speed) < 1e-5) {
            value = goal;
            speed = 0;
          } else {
            value = goal + bounded;
            speed = fade * (speed * cos - (stiffness * displacement + decay * speed) * sinOverFrequency);
            if ((bounded === limit && speed > 0) || (bounded === -limit && speed < 0)) speed = 0;
          }
        }
        position[axis] = value;
        velocity[i] = speed;
        previousTarget[axis] = end;
      }
      return position;
    },
  };
}
