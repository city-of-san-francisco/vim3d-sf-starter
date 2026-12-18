import { fromStorageGraph } from '@constructive-3d/core';
import { mountConstructive3DOverlay, Constructive3DCommandPalette, Constructive3DPlayer, Constructive3DViewControls } from '@constructive-3d/threejs';
import { ElevationSources } from '@constructive-3d/tiles';
import { TileBuilders } from '@constructive-3d/tiles/esm/builders.js';
import { attachTileBuilders } from '@constructive-3d/tiles/esm/three.js';
import { Color, WebGLRenderer } from 'three';

export class HousingViewControls extends Constructive3DViewControls {
  constructor(player, ...options) {
    super(player, ...options);
    this.adapter = player.adapter;
  }

  bounds() {
    return this.withoutBackdrop(() => super.bounds());
  }

  pick(clientX, clientY) {
    return this.withoutBackdrop(() => super.pick(clientX, clientY));
  }

  withoutBackdrop(inspect) {
    const vista = ['/obj/sunset', '/obj/sf-horizon'].map(path => this.adapter.getObject(path))
      .filter(object => object?.visible);
    for (const object of vista) object.visible = false;
    try {
      return inspect();
    } finally {
      for (const object of vista) object.visible = true;
    }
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
  const player = new Constructive3DPlayer(scene, { renderer, loop: true, camera: payload.view?.camera, onDiagnostics: console.error });
  if (payload.view?.backgroundColor) player.adapter.scene.background = new Color(...payload.view.backgroundColor);
  const controls = new HousingViewControls(player, canvas, { keyTarget: window });
  const overlay = mountConstructive3DOverlay(canvas.parentElement, controls, new Constructive3DCommandPalette({ controls }));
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
