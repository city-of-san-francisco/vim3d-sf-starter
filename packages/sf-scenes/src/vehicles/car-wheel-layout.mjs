export function carAxles({ lengthM, wheelbaseM, wheelRadiusM, windows }) {
  const offset = windows === 'cargo'
    ? Math.min(0.04 * lengthM, (lengthM - wheelbaseM) / 2 - wheelRadiusM)
    : 0.04 * lengthM;
  const front = wheelbaseM / 2 + offset;
  return [front, front - wheelbaseM];
}

export const carHalfTrack = (body, width = body.wheelWidthM) =>
  body.widthM / 2 - width / 2 + (body.wheelOutsetM ?? 0.03);
