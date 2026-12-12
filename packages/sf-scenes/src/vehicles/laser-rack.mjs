/**
 * The Illuminate laser rack: a black roof frame carrying one laser per fixture of a
 * Wave Grid layout. The layout is Wave Grid's own preset, so the rack, its fixture
 * order and the looks that run on it are the ones the real rig uses.
 */
import { presets } from '@wavegrid/layout/client';

export const LASER_RACK_LAYOUT = 'grid-7x2';
export const ILLUMINATE_SPRINTER = 'illuminate-sprinter';

const HOUSING = { width: 0.17, height: 0.13, depth: 0.34 };
const RAIL = 0.04;

export function laserRackLayout(id = LASER_RACK_LAYOUT) {
  const preset = presets[id];
  if (!preset) throw new Error(`Unknown Wave Grid layout: ${id}`);
  return preset();
}

/**
 * Adds the rack to a car built by buildVehicle and returns where each laser fires
 * from, in fixture order. Columns run across the roof and row 0 is the front row,
 * so the rack fires forward over the windshield like the WELCOME van.
 */
export function buildLaserRack(add, { top, halfWidth, centerZ, length }, { box }, layout = laserRackLayout()) {
  const cols = Math.max(1, layout.cols ?? 1);
  const rows = Math.max(1, layout.rows ?? 1);
  const spanX = cols > 1 ? Math.min(halfWidth * 1.7, (cols - 1) * 0.27) : 0;
  const spanZ = rows > 1 ? Math.min(length * 0.6, (rows - 1) * 0.62) : 0;
  const railY = top + 0.09;
  const housingY = railY + RAIL / 2 + HOUSING.height / 2;
  const frameX = spanX / 2 + HOUSING.width / 2 + 0.05;
  const frameZ = spanZ / 2 + HOUSING.depth / 2 + 0.04;

  for (const s of [-1, 1]) {
    add('laserHousing', box(RAIL, RAIL, frameZ * 2, [s * frameX, railY, centerZ]));
    for (const k of [-1, 1]) {
      add('laserHousing', box(RAIL, 0.09, RAIL, [s * frameX, top + 0.035, centerZ + k * (frameZ - RAIL)]));
    }
  }
  const mounts = [];
  const rowZ = new Set();
  for (const fixture of layout.fixtures) {
    const x = (fixture.u - 0.5) * spanX;
    const z = centerZ + (0.5 - fixture.v) * spanZ;
    rowZ.add(z);
    add('laserHousing', box(HOUSING.width, HOUSING.height, HOUSING.depth, [x, housingY, z]));
    const front = z + HOUSING.depth / 2;
    add('laserLens', box(HOUSING.width * 0.55, HOUSING.height * 0.5, 0.014, [x, housingY + 0.005, front + 0.007]));
    mounts.push({ index: fixture.index, row: fixture.row, col: fixture.col, u: fixture.u, v: fixture.v,
      position: [x, housingY + 0.005, front + 0.016] });
  }
  for (const z of rowZ) add('laserHousing', box(frameX * 2, RAIL, RAIL * 1.5, [0, railY, z]));
  return { layout: layout.id, cols, rows, mounts };
}
