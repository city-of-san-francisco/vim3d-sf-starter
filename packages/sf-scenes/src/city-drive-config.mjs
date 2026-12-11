import { extent, localProjection } from './geometry.mjs';

export const cityDriveName = 'sf-city-drive';
export const cityDriveOrigin = [-122.4202, 37.7783];
export const cityDriveBbox = [-122.517, 37.707, -122.355, 37.835];
export const defaultDriveRadius = 420;
export const maxDriveRadius = 1200;
export const cityDriveHorizon = Object.freeze({ extent: 24_000, cameraFar: 30_000, zoom: 11, spacing: 180 });
const projection = localProjection(cityDriveOrigin);
const project = point => projection.scene(projection.eastNorth(point));
const [west, south, east, north] = cityDriveBbox;

export const cityDriveBounds = extent([
  [west, south], [west, north], [east, south], [east, north],
].map(project));

export function cityDriveRoute() {
  const [x, z] = project([-122.41657, 37.777328]);
  const [aheadX, aheadZ] = project([-122.417471476, 37.77661814]);
  return { spawn: { x, y: 0, z, yaw: Math.atan2(aheadX - x, aheadZ - z) }, city: true };
}
