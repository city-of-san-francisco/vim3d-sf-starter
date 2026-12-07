import { localProjection } from './geometry.mjs';
import { geometryBounds, surfaceMesh } from './meshes.mjs';
import { groundTopM } from './surface.mjs';

export const embarcaderoOrigin = Object.freeze([-122.394747579, 37.794479718]);
const ferryBuildingAnchor = [-122.393599, 37.795445];

function plazaFrame(projection) {
  const [ferryE, ferryN] = projection.eastNorth(ferryBuildingAnchor);
  const len = Math.hypot(ferryE, ferryN);
  const uNE = [ferryE / len, ferryN / len];
  const uSE = [uNE[1], -uNE[0]];
  const toScene = (alongNE, acrossSE) => [
    alongNE * uNE[0] + acrossSE * uSE[0],
    -(alongNE * uNE[1] + acrossSE * uSE[1]),
  ];
  const rect = (along0, along1, across0, across1) => [
    toScene(along0, across0),
    toScene(along1, across0),
    toScene(along1, across1),
    toScene(along0, across1),
  ];
  return { toScene, rect };
}

function circleRing([cx, cz], radius, segments = 24) {
  return Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * 2 * Math.PI;
    return [cx + radius * Math.cos(angle), cz + radius * Math.sin(angle)];
  });
}

function surface(name, ring, offsetM, color) {
  const geometry = surfaceMesh([ring], groundTopM + offsetM);
  const boundsMeters = geometryBounds(geometry);
  const [x, centerY, z] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
  return { name, geometry, color, center: [x, z], centerY, boundsMeters, terrainOffset: offsetM };
}

export function embarcaderoPlazaMeshes(origin = embarcaderoOrigin) {
  const projection = localProjection(origin);
  const frame = plazaFrame(projection);
  const meshes = [];

  meshes.push(surface('embarcadero-plaza-concrete-apron', frame.rect(6, 44, -34, 34), 0.05, '#a8aaa6'));
  for (let i = 0; i < 6; i++) {
    const a0 = 8 + i * 5.6;
    meshes.push(surface(
      `embarcadero-apron-band-${i + 1}`,
      frame.rect(a0, a0 + 2.4, -28, 28),
      0.075,
      i % 2 === 0 ? '#c4c2bc' : '#737679',
    ));
  }

  for (const [name, bounds] of [
    ['embarcadero-brick-median', [12, 30, -2.5, 11.5]],
    ['embarcadero-brick-se-terrace', [4, 42, 16, 48]],
    ['embarcadero-brick-nw-terrace', [8, 42, -46, -18]],
  ]) {
    meshes.push(surface(name, frame.rect(...bounds), 0.095, '#8f594c'));
  }
  meshes.push(
    surface('embarcadero-brick-curb-nw', frame.rect(12, 30, -3.1, -2.5), 0.11, '#c9c6be'),
    surface('embarcadero-brick-curb-se', frame.rect(12, 30, 11.5, 12.1), 0.11, '#c9c6be'),
  );

  meshes.push(surface('harry-bridges-plaza-base', frame.rect(64, 102, -44, 44), 0.05, '#b5b4ae'));
  for (let i = 0; i < 6; i++) {
    const a0 = 66 + i * 5.8;
    meshes.push(surface(
      `harry-bridges-band-${i + 1}`,
      frame.rect(a0, a0 + 2.6, -40, 40),
      0.075,
      i % 2 === 0 ? '#cbc9c2' : '#7a7d80',
    ));
  }
  for (const [label, across] of [['nw', -21], ['se', 21]]) {
    meshes.push(surface(
      `harry-bridges-medallion-${label}`,
      circleRing(frame.toScene(83, across), 9.5, 24),
      0.09,
      '#63676b',
    ));
  }

  for (let i = 0; i < 11; i++) {
    const across = -15 + i * 3;
    const center = frame.toScene(8.5, across);
    const footprint = frame.rect(8.39, 8.61, across - 0.11, across + 0.11);
    meshes.push({
      name: `embarcadero-bollard-${i + 1}`,
      color: '#e6e8ea',
      center,
      centerY: groundTopM + 0.52,
      geometry: { primitive: 'extrude', footprint, base: groundTopM + 0.06, height: 0.92 },
    });
  }

  for (let i = 0; i < 7; i++) {
    const across = -10.5 + i * 3.5;
    meshes.push(surface(
      `embarcadero-crosswalk-${i + 1}`,
      frame.rect(2.2, 6.0, across - 0.55, across + 0.55),
      0.095,
      '#e2e2dd',
    ));
  }

  return meshes;
}
