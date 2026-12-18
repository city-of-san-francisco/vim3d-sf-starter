import { sampleNoise2D } from '@constructive-3d/core';

export function noiseHeightfield({ columns, rows, origin, spacing, gain = 0.5, ...noise } = {}) {
  if (!Number.isInteger(columns) || columns < 2 || !Number.isInteger(rows) || rows < 2 ||
    columns * rows > 1_000_000 || !Array.isArray(origin) || origin.length !== 2 ||
    !Array.from(origin).every(Number.isFinite) || !Array.isArray(spacing) || spacing.length !== 2 ||
    !Array.from(spacing).every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Noise terrain requires a finite grid with positive spacing and 4–1000000 samples');
  }
  const settings = { ...noise, persistence: gain };
  const heights = Array.from({ length: columns * rows }, (_, i) =>
    sampleNoise2D(origin[0] + i % columns * spacing[0], origin[1] + Math.floor(i / columns) * spacing[1], settings));
  return { columns, rows, origin, spacing, heights };
}
