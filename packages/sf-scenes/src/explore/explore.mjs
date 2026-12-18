/**
 * Explore San Francisco: the whole city streamed round the camera, as City Drive streams it,
 * drawn through Fly for Fog's renderer (`stage.mjs`), with places to jump to (`scenes.mjs`).
 *
 * The page waits for the sea and the fog (`sea.mjs`), then streams the city. The Constructive3D player
 * draws through the stage, and its view controls move the camera. `#scene=<id>` in the address
 * opens at a place, and `window.explore.ready` turns true once the view has finished loading,
 * which is what `pnpm shots` waits for.
 */
import { daylight, fromStorageGraph, solarPosition } from '@constructive-3d/core';
import { Constructive3DPlayer, Constructive3DViewControls } from '@constructive-3d/threejs';
import { ElevationSources } from '@constructive-3d/tiles';
import { TileBuilders } from '@constructive-3d/tiles/esm/builders.js';
import { cityDriveOrigin } from '../city-drive-config.mjs';
import { localProjection } from '../geometry.mjs';
import { solarHour } from '../golden-hour/karl.mjs';
import { createFogCity } from './fog-city.mjs';
import { exploreScenes } from './scenes.mjs';
import { Stage } from './stage.mjs';

const canvas = document.querySelector('#world');
const panel = document.querySelector('#panel');
const list = document.querySelector('#scenes');
const slider = document.querySelector('#time');
const hourOut = document.querySelector('#hour');
const status = document.querySelector('#status');
const message = document.querySelector('#message');
const curtain = document.querySelector('#curtain');
const curtainTitle = document.querySelector('#curtain-title');
const curtainNote = document.querySelector('#curtain-note');
const [lon, lat] = cityDriveOrigin;
const projection = localProjection(cityDriveOrigin);
const toScene = ([la, lo, y]) => { const [x, z] = projection.scene(projection.eastNorth([lo, la])); return [x, y, z]; };
const midnight = Date.parse('2026-07-25T00:00:00-07:00');

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message: text }) => text).join('\n'));
  return result.value;
}
async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path}: ${response.status}`);
  return response.json();
}
function notice(text) {
  message.textContent = text;
  message.hidden = !text;
}

async function start() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('panel') === '0') panel.classList.add('hidden');
  // A fixed size for stills, whatever the window: `?size=1600x900`.
  const size = new URLSearchParams(location.search).get('size')?.match(/^(\d+)x(\d+)$/);
  if (size) Object.assign(canvas.style, { width: `${size[1]}px`, height: `${size[2]}px` });
  // Relative, so that the page works from the viewer and from a copy in a folder of a static site (`site.mjs`).
  const payload = await json('scene.json');
  if ('diagnostics' in payload) value(payload);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  const elevation = new ElevationSources();
  const scene = value(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(scene, { signal: AbortSignal.timeout(45_000) });

  const stage = new Stage(canvas, { pixelRatio: Number(params.get('dpr') ?? Math.min(devicePixelRatio, 1.75)) });
  const player = new Constructive3DPlayer(scene, { renderer: stage.renderer, plugins: [stage.plugin], camera: payload.view?.camera,
    shadows: false, ambientOcclusion: false,
    onDiagnostics: diagnostics => notice(diagnostics.map(({ message: text }) => text).join('\n')) });
  value(player.renderFrame(0));
  // The game keymap flies with W, A, S and D as they are; Constructive3D's default vi keymap spends them on wireframe, lights and
  // shading, flies only with the right button held, and resets the camera on H, which hides the panel here.
  const controls = new Constructive3DViewControls(player, canvas, { keyTarget: window, preset: 'game' });

  const fog = await createFogCity({ stage, scene: player.adapter.scene, radius: Number(params.get('radius') ?? 900),
    farRadius: Number(params.get('far') ?? 5600), traffic: Number(params.get('traffic') ?? 20), notice,
    onProgress: text => { status.textContent = curtainNote.textContent = text; } });
  const { city, sea, cover, trees, far, lamps, houses, groundAt, placeAt } = fog;

  let clock = midnight + 18 * 3600e3, current, frames = 0, lastJump = 0, settling = null;
  /**
   * Puts the eye and its target where a place says, by their heights above the ground. Until the tiles under them load
   * the ground is the sea world's coarser one; the view is set again once, from the tiles' own ground, unless it has been
   * moved in the meantime.
   */
  function stand(from, to) {
    const eye = placeAt(from), aim = placeAt(to), view = { position: eye.point, target: aim.point, near: from[2] < 10 ? 0.3 : 1, far: 40000 };
    controls.setView(view);
    settling = eye.fine && aim.fine ? null : { from, to, view };
  }
  function settle() {
    if (!settling) return;
    const now = controls.getView(), { from, to, view } = settling;
    if (!now || now.position.some((v, i) => Math.abs(v - view.position[i]) > 1e-3)) { settling = null; return; }
    if (!placeAt(from).fine || !placeAt(to).fine) return;
    stand(from, to);
  }
  const setHour = hour => {
    clock = midnight + hour * 3600e3;
    slider.value = String(hour);
    hourOut.textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
  };
  function jump(id) {
    const place = exploreScenes.find(entry => entry.id === id) ?? exploreScenes[0];
    current = place;
    stand(place.from, place.to);
    const at = Date.parse(place.time);
    setHour((at - midnight) / 3600e3);
    const karl = sea.karl;
    karl.hold = typeof place.fog === 'number' ? place.fog : null;
    karl.day = place.fog === 'late' ? 0 : 1;
    karl.lastHour = -1;
    stage.time.value = 0;
    stage.refreshSky();
    for (const button of list.children) button.setAttribute('aria-current', String(button.dataset.id === place.id));
    lastJump = frames;
    tick(0);
  }
  for (const place of exploreScenes) {
    const button = document.createElement('button');
    button.textContent = place.title;
    button.dataset.id = place.id;
    button.addEventListener('click', () => { location.hash = `scene=${place.id}`; });
    list.append(button);
  }
  slider.addEventListener('input', () => setHour(Number(slider.value)));
  addEventListener('hashchange', () => visit(new URLSearchParams(location.hash.slice(1)).get('scene')));
  let visiting = 0, hurry = false;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const nearReady = () => fog.nearReady(player.getRenderCamera()?.position);
  /**
   * Goes to a place behind the curtain: the view is covered, the place loads, the camera settles onto the tiles' own
   * ground, and the light meter, the sky's light and the fog settle on a few seconds run at once. Only then does the
   * curtain lift, so a place is never seen half built.
   */
  async function visit(id) {
    const mine = ++visiting, place = exploreScenes.find(entry => entry.id === id) ?? exploreScenes[0];
    curtainTitle.textContent = place.title;
    curtainNote.textContent = `${new Date(place.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })} · loading`;
    const covered = !curtain.classList.contains('open');
    curtain.classList.remove('open');
    if (!covered) await pause(470);
    if (mine !== visiting) return;
    jump(place.id);
    hurry = true;
    const started = performance.now();
    while (!nearReady() && performance.now() - started < 15_000) {
      await frame();
      if (mine !== visiting) return;
    }
    for (let i = 0; i < 40; i++) tick(0.1);
    await frame();
    if (mine !== visiting) return;
    hurry = false;
    curtain.classList.add('open');
  }
  addEventListener('keydown', event => { if (event.key === 'h' || event.key === 'H') panel.classList.toggle('hidden'); });
  addEventListener('resize', () => stage.resize());

  function tick(dt) {
    const camera = player.getRenderCamera();
    if (!camera) return;
    settle();
    fog.update(camera, dt, { hurry });
    const sun = solarPosition(clock, lat, lon);
    stage.update(dt, { sun: sun.direction, hour: solarHour(clock, lon), focus: controls.getTarget() });
    city.setDaylight(daylight(sun.elevation));
    player.redraw();
    frames++;
    const { loaded, pending } = city.status;
    status.textContent = `${loaded} tiles${pending ? ` · loading ${pending}` : ''} · ${stage.drawn.triangles.toLocaleString()} triangles`;
  }
  let last = performance.now();
  function loop(now) {
    // The next frame is asked for first, so that one failure is reported and drawing carries on.
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      tick(dt);
    } catch (error) {
      console.error(error);
      notice(error.stack ?? String(error));
    }
  }
  requestAnimationFrame(loop);
  // Stills take their own pictures; an ordinary visit opens on its first place behind the curtain.
  if (!new URLSearchParams(location.search).get('shots')) visit(params.get('scene') ?? exploreScenes[0].id);
  else { jump(params.get('scene') ?? exploreScenes[0].id); curtain.classList.add('open'); }
  /** For `pnpm shots`: each place in turn, once it has loaded and the light meter has settled, posted to the viewer as a PNG. */
  async function shoot(ids) {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (const id of ids) {
      jump(id);
      const started = performance.now();
      while (!window.explore.ready && performance.now() - started < 180_000) await frame();
      // The light meter follows the picture over a few seconds; it is given eight, run at once, so every still is settled.
      for (let i = 0; i < 80; i++) tick(0.1);
      for (let i = 0; i < 10; i++) await frame();
      // The picture is taken in the same task as the frame is drawn, before the browser clears it.
      const png = await new Promise(resolve => { tick(1 / 60); canvas.toBlob(resolve, 'image/png'); });
      await fetch(`/shot/${id}.png`, { method: 'POST', body: png });
    }
    await fetch('/shot/done', { method: 'POST' });
  }
  window.explore = {
    stage, player, controls, city, sea, cover, trees, far, lamps, houses, scenes: exploreScenes, jump, toScene,
    /** Looks from `from` at `to`, each latitude, longitude and metres above the ground, at `hour` if given. */
    look(from, to, hour) {
      stand(from, to);
      if (hour !== undefined) setHour(hour);
      tick(0);
    },
    /** The view as latitude, longitude and height for `from` and `to`, to paste into `scenes.mjs`. */
    where() {
      const view = controls.getView(), back = ([x, y, z]) => { const [lo, la] = projection.wgs84([x, z]); return [+la.toFixed(5), +lo.toFixed(5), +(y - groundAt(x, z)).toFixed(1)]; };
      return view && { from: back(view.position), to: back(view.target) };
    },
    /** Runs `seconds` of frames now, for a hidden page or a capture. */
    step(seconds) { for (let t = 0; t < seconds; t += 1 / 30) tick(1 / 30); },
    /** True once the place in view has finished loading. */
    // Stills wait for every streamed tile and the far city out to 4.5 km; past that the air hides what is missing.
    get ready() {
      const p = player.getRenderCamera()?.position;
      return Boolean(current && p) && nearReady() && city.status.pending === 0 && far.loadedWithin(p.x, p.z, 4500) && frames - lastJump > 40;
    },
  };
  const shots = new URLSearchParams(location.search).get('shots');
  if (shots) shoot(shots === 'all' ? exploreScenes.map(({ id }) => id) : shots.split(','));
}

start().catch(error => notice(error.stack ?? String(error)));
