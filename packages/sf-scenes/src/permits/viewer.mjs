import { fromStorageGraph } from '@vim3d/core';
import { mountVim3DOverlay, Vim3DCommandPalette, Vim3DPlayer, Vim3DViewControls } from '@vim3d/threejs';
import { ElevationSources } from '@vim3d/tiles';
import { TileBuilders } from '@vim3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@vim3d/tiles/esm/three.js';
import { Color, WebGLRenderer } from 'three';

export function excludeVistaFromNavigation(adapter) {
  for (const path of ['/obj/sunset', '/obj/sf-horizon']) {
    const backdrop = adapter.getObject(path);
    if (backdrop) backdrop.userData.vim3dHelper = true;
  }
}

function value(result) {
  if ('diagnostics' in result) throw new Error(result.diagnostics.map(({ message }) => message).join('\n'));
  return result.value;
}

export async function start(canvas) {
  const response = await fetch('/scene.json');
  if (!response.ok) throw new Error(`Could not load the scene: ${response.status}`);
  const payload = await response.json();
  if ('diagnostics' in payload) value(payload);
  const builders = new TileBuilders(payload.builders ? (await import(payload.builders)).default : []);
  const elevation = new ElevationSources();
  const scene = value(fromStorageGraph(payload.graph, { contexts: elevation.contexts(builders.contexts()) }));
  await elevation.load(scene, { signal: AbortSignal.timeout(45_000) });

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const player = new Vim3DPlayer(scene, { renderer, loop: true, camera: payload.view?.camera, onDiagnostics: console.error });
  if (payload.view?.backgroundColor) player.adapter.scene.background = new Color(...payload.view.backgroundColor);
  player.addRenderHook({ beforeRender: () => excludeVistaFromNavigation(player.adapter) });
  const controls = new Vim3DViewControls(player, canvas, { keyTarget: window });
  const overlay = mountVim3DOverlay(canvas.parentElement, controls, new Vim3DCommandPalette({ controls }));
  const resize = () => {
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    value(player.renderFrame(player.getFrame()));
  };
  resize();
  const detachTiles = attachTileBuilders(player, scene, builders, { onError: console.error });
  window.addEventListener('resize', resize);
  player.play();
  const events = new EventSource('/events');
  events.addEventListener('message', () => location.reload());
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    events.close();
    window.removeEventListener('resize', resize);
    detachTiles();
    overlay.dispose();
    controls.dispose();
    player.dispose();
    renderer.dispose();
  });
}
