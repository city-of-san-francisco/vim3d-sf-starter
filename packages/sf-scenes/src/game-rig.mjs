import { compileScene, toStorageGraph } from '@constructive-3d/core';
import goldenGate from '../districts/golden-gate-bridge.fbp.json' with { type: 'json' };
import market from '../districts/market-street.json' with { type: 'json' };
import { cityDriveName, cityDriveRoute } from './city-drive-config.mjs';
import { CAR_CAMERAS } from './driving.mjs';
import { localProjection } from './geometry.mjs';
import { serializeObjects } from './c3d.mjs';
import { CarAsset, PLAYER_CAR } from './vehicles/car-asset.mjs';

export function driveRoute(name) {
  if (name === cityDriveName) return cityDriveRoute();
  const project = (origin, coords) => {
    const projection = localProjection(origin);
    return coords.map(point => projection.scene(projection.eastNorth(point)));
  };
  if (name === 'golden-gate-bridge') {
    const { props } = goldenGate.nodes.find(({ type }) => type === 'gen:bridge');
    const origin = props.find(({ name }) => name === 'origin').value;
    const [span] = props.find(({ name }) => name === 'options').value.sections;
    const [start, end] = project(origin, [span.start, span.end]);
    const dx = end[0] - start[0], dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    const y = span.deck.heightM + 0.06;
    const distance = 137;
    const lane = span.road.laneWidthM * 0.5;
    const x = start[0] + (distance * dx - lane * dz) / length;
    const z = start[1] + (distance * dz + lane * dx) / length;
    return {
      spawn: { x, y, z, yaw: Math.atan2(dx, dz) },
      bridge: { start, end, y, halfWidth: span.road.laneWidthM * span.road.lanesPerSide,
        deckHalfWidth: span.deck.widthM / 2, walkwayY: span.deck.heightM + 0.25 },
    };
  }
  if (name === 'market-street') {
    const [[x, z], [aheadX, aheadZ]] = project(market.origin, [[-122.4041, 37.78699], [-122.406, 37.7855]]);
    return { spawn: { x, y: 0.51, z, yaw: Math.atan2(aheadX - x, aheadZ - z) } };
  }
  throw new Error(`Game mode is available for golden-gate-bridge, market-street and ${cityDriveName} scenes`);
}

export function carRigSource({ includeBody = true } = {}) {
  const meshes = includeBody ? new CarAsset(PLAYER_CAR).model.meshes : [];
  return [
    'use @constructive-3d/core',
    serializeObjects(meshes, {}, { root: 'car-rig' }),
    ...CAR_CAMERAS.flatMap(({ id, position, target, up, fovy }) => [
      'add camera', `name car-${id}`, `parent /obj/car-${id} /obj/car-rig`,
      `position ${position.join(' ')}`, ...(up ? [`up ${up.join(' ')}`] : []),
      `camera lookat ${target.join(' ')}`, `fovy ${fovy}`, 'znear 0.055', 'zfar 12000',
    ]),
    'view camera car-chase',
  ].join('\n');
}

export function driveSetup(name) {
  const route = driveRoute(name);
  const rig = compileScene({ path: 'car-camera-rig.c3d', text: carRigSource({ includeBody: false }) });
  if ('diagnostics' in rig) throw new Error(rig.diagnostics.map(({ message }) => message).join('\n'));
  return { route, rig: toStorageGraph(rig.value) };
}
