/**
 * Driving through Fly for Fog's renderer: the game's car, cameras, traffic and HUD, drawn by the explorer's `Stage` over
 * the explorer's city (`explore/fog-city.mjs`), with the game's time of day placing the sun, the fog and the lamps.
 *
 * `pnpm run view dist/sf-city-drive.c3d --game --fog` turns it on; `?renderer=fog` or `?renderer=plain` in the address
 * overrides what the viewer chose.
 */
import { solarPosition } from '@constructive-3d/core';
import { cityDriveOrigin } from './city-drive-config.mjs';
import { createFogCity } from './explore/fog-city.mjs';
import { Stage } from './explore/stage.mjs';
import { solarHour } from './golden-hour/karl.mjs';

const [lon, lat] = cityDriveOrigin;
/** A jump of the clock larger than this, as from a time preset, bakes the sky's light again at once. */
const SKY_JUMP_MS = 20 * 60_000;
/** The longest step the fog and the sea take in one frame, so a stalled tab does not lurch on its return. */
const MAX_STEP_S = 0.1;

/**
 * Whether the game draws through Fly for Fog: the viewer's choice in `/game.json`, unless the address says otherwise. Only
 * the city drive over real terrain with its street lamps has the fog world to draw: it has no flat ground or dark streets.
 */
export function fogRequested(setup, search = '') {
  const { route, streaming } = setup ?? {};
  if (!route?.city || streaming?.flat || streaming?.streetlights === false) return false;
  const choice = new URLSearchParams(search).get('renderer');
  return choice === 'fog' || (choice !== 'plain' && setup.renderer === 'fog');
}

/** The sun's direction (x east, y up, z south) and the solar hour the fog follows, at `epochMs` over the city. */
export function fogSun(epochMs) {
  const sun = solarPosition(epochMs, lat, lon);
  return { direction: sun.direction, elevation: sun.elevation, hour: solarHour(epochMs, lon) };
}

/** The stage the player draws through, sized as the explorer sizes it. */
export function createFogStage(canvas, pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 1.75)) {
  return new Stage(canvas, { pixelRatio });
}

/**
 * Mounts the explorer's city in the player's scene for `stage` and returns what the game drives on: `world` is City
 * Drive's streamed world (status, minimap tiles, daylight), `surfaceAt` the ground under the wheels in the stage's
 * metres above the sea, and `frame` advances the city, the fog and the light before each draw.
 */
export async function mountFogDrive(player, stage, { streaming = {}, notice, onProgress } = {}) {
  const fog = await createFogCity({
    stage, scene: player.adapter.scene, radius: streaming.radius ?? 900, traffic: streaming.traffic ?? 20,
    seed: streaming.seed, notice, onProgress,
  });
  let lastFrame, lastEpoch;
  return {
    fog,
    world: fog.city,
    surfaceAt: fog.surfaceAt,
    /**
     * `camera` is the one being drawn through, `epochMs` the game's clock, `focus` what the sun's shadows are kept over
     * (the car, or the free-fly target) and `car` the driven car's state, which City Drive's cars keep clear of.
     */
    frame(camera, { epochMs, focus, car, now = performance.now() }) {
      const dt = lastFrame === undefined ? 0 : Math.min(MAX_STEP_S, (now - lastFrame) / 1000);
      lastFrame = now;
      fog.update(camera, dt, { player: car });
      if (lastEpoch !== undefined && Math.abs(epochMs - lastEpoch) > SKY_JUMP_MS) stage.refreshSky();
      lastEpoch = epochMs;
      const sun = fogSun(epochMs);
      stage.update(dt, { sun: sun.direction, hour: sun.hour, focus });
    },
    /** Forgets the last frame's time, as after the tab was hidden, so the next frame does not take a long step. */
    pause() {
      lastFrame = undefined;
    },
    dispose() {
      fog.dispose();
    },
  };
}
