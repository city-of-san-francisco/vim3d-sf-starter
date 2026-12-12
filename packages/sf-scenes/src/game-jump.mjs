const CHARGE_SECONDS = 0.9;
const GRAVITY = 14;
const FLIP_RATE = 9;
const LEVEL_SECONDS = 0.27;
const TURN = 2 * Math.PI;

export function jumpCharge(seconds) {
  return Math.min(1, Math.max(0, seconds / CHARGE_SECONDS));
}

export function launchJump(ground, charge) {
  const { y, pitch, roll } = ground;
  return { y, velocityY: 4 + 9.5 * charge, pitch, roll, pitchTurn: 0, rollTurn: 0, ground };
}

function levelAngle(angle, blend) {
  return angle + (Math.round(angle / TURN) * TURN - angle) * blend;
}

function flightRemaining({ y, velocityY }, ground) {
  const height = Math.max(0, y - ground.y);
  return (velocityY + Math.sqrt(velocityY ** 2 + 2 * GRAVITY * height)) / GRAVITY;
}

export function advanceJump(state, jump, input, elapsed, groundAt) {
  const { speed, yaw } = state;
  const next = {
    ...state,
    x: state.x + Math.sin(yaw) * speed * elapsed,
    z: state.z + Math.cos(yaw) * speed * elapsed,
  };
  const nextGround = groundAt(next);
  const pose = nextGround ? next : state;
  const ground = nextGround ?? groundAt(state) ?? jump.ground;
  const y = jump.y + (jump.velocityY - GRAVITY * elapsed / 2) * elapsed;
  const velocityY = jump.velocityY - GRAVITY * elapsed;
  const spinSeconds = Math.min(elapsed, Math.max(0, flightRemaining(jump, ground) - LEVEL_SECONDS));
  const pitchTurn = jump.pitchTurn + input.pitch * FLIP_RATE * spinSeconds;
  const rollTurn = jump.rollTurn + input.roll * FLIP_RATE * spinSeconds;
  const nextJump = { ...jump, y: Math.max(y, ground.y), velocityY, pitchTurn, rollTurn, ground };
  if (velocityY <= 0 && y <= ground.y) {
    return { state: { ...pose, y: ground.surfaceY }, ground, landed: true, jump: nextJump };
  }
  return { state: pose, ground, landed: false, jump: nextJump };
}

export function jumpTilt(jump) {
  const { ground } = jump;
  const t = Math.max(0, 1 - flightRemaining(jump, ground) / LEVEL_SECONDS);
  const blend = t * t * (3 - 2 * t);
  return {
    pitch: jump.pitch + (ground.pitch - jump.pitch) * blend + levelAngle(jump.pitchTurn, blend),
    roll: jump.roll + (ground.roll - jump.roll) * blend + levelAngle(jump.rollTurn, blend),
  };
}

export function jumpTricks({ pitchTurn, rollTurn }) {
  return [[rollTurn, 'KICKFLIP'], [pitchTurn, pitchTurn > 0 ? 'FRONTFLIP' : 'BACKFLIP']]
    .map(([angle, name]) => {
      const count = Math.floor(Math.abs(angle) / TURN);
      return count > 1 ? `${name} ×${count}` : count ? name : '';
    })
    .filter(Boolean).join(' · ');
}
