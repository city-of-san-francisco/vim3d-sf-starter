import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { openQueryTiles } from '@constructive-3d/tiles/query-tiles.js';
import { attachTileBuilders } from '@constructive-3d/tiles/three.js';
import { Group, PerspectiveCamera } from 'three';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { createDemLoader, terrariumUrl } from '../src/dem.mjs';
import { frontierTowerModel } from '../src/frontier-tower.mjs';
import { localProjection } from '../src/geometry.mjs';
import { groundCoverFeatures } from '../src/ground-cover.mjs';
import { executeDistrict } from '../src/map-graph.mjs';
import { loadDataSf } from '../src/sources.mjs';
import { withoutLiveTiles } from '../src/scene-tiles.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import { serializeScene } from '../src/c3d.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const bbox = [-122.434, 37.777, -122.433, 37.778];
const polygon = {
  type: 'Polygon',
  coordinates: [[[-122.4337, 37.7772], [-122.4336, 37.7772], [-122.4336, 37.7773],
    [-122.4337, 37.7773], [-122.4337, 37.7772]]],
};
const collection = features => Response.json({ type: 'FeatureCollection', features });
const renderScript = fileURLToPath(new URL('../src/render.mjs', import.meta.url));

test('DataSF geometry binds a bbox with stable order and normalizes feature IDs', async () => {
  const feature = { type: 'Feature', geometry: polygon, properties: { sf16_bldgid: 'synthetic', hgt_median_m: 12 } };
  const features = await loadDataSf('building-footprints', bbox, { fetchPage: async url => {
    assert.equal(url.hostname, 'data.sf.gov');
    assert.equal(url.pathname, '/resource/ynuv-fyni.geojson');
    assert.match(url.searchParams.get('$where'), /intersects\(shape, 'POLYGON \(\(-122\.434 37\.777/);
    assert.equal(url.searchParams.get('$order'), 'sf16_bldgid, :id');
    return collection([feature]);
  } });
  assert.deepEqual(features, [{ ...feature, id: 'synthetic' }]);
});

test('tree rows use longitude-first coordinates and numeric range filters', async () => {
  const properties = { longitude: '-122.4336', latitude: '37.7773', treeid: 'tree', species: 'example' };
  const [tree] = await loadDataSf('street-trees', bbox, { fetchPage: async url => {
    assert.equal(url.pathname, '/resource/tkzw-k3nq.json');
    assert.match(url.searchParams.get('$where'), /longitude between -122\.434 and -122\.433/);
    return Response.json([properties]);
  } });
  assert.deepEqual(tree.geometry, { type: 'Point', coordinates: [-122.4336, 37.7773] });
});

test('terrain fetch delegates to upstream and uses origin-relative metres', async () => {
  const tile = terrariumTile(() => 31);
  const dem = await createDemLoader(async url => {
    assert.ok(String(url).startsWith(terrariumUrl.split('{z}')[0]));
    return new Response(tile);
  })({ bbox, origin: [-122.4335, 37.7775], zoom: 14, spacingM: 25 });
  assert.equal(dem.datumM, 31);
  assert.ok(dem.grid.heights.length > 4);
  assert.ok(dem.grid.heights.every(height => height === 0));
});

function streamScene(name, text) {
  const compiled = compileScene({ path: `${name}.c3d`, text }, { contexts: tileBuilders.contexts() });
  assert.equal(compiled.diagnostics, undefined);
  return compiled.value;
}

test('Potrero Hill and Coit Tower select landmarks from live footprints by position', async () => {
  const entries = await sceneEntries();
  for (const [name, landmark, part, makeOrdinary] of [
    ['potrero-hill', 'potrero-power-station', 'stack', true],
    ['telegraph-hill', 'coit-tower', 'shaft', false],
  ]) {
    const entry = entries.get(name);
    const [lon, lat] = entry.config.origin;
    const text = await buildScene(name, entry, { flat: true });
    assert.doesNotMatch(text, new RegExp(`name ${landmark}--`));
    const bindings = tileBuilders.bindings(streamScene(name, text));
    assert.deepEqual(bindings.map(({ config }) => config.idField).sort(),
      makeOrdinary ? ['cnn', 'objectid', 'sf16_bldgid'] : ['sf16_bldgid']);
    const binding = bindings.find(({ config }) => config.idField === 'sf16_bldgid');
    const footprint = (offset, id) => ({
      type: 'Feature', properties: { sf16_bldgid: id, hgt_median_m: 12 },
      geometry: { type: 'Polygon', coordinates: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]
        .map(([x, y]) => [lon + offset + x * 0.00003, lat + y * 0.00003])] },
    });
    const group = await binding.build({ features: [footprint(0, 'fixture-landmark'), footprint(0.00011, 'fixture-neighbor')] },
      { origin: binding.config.origin, props: binding.props });
    assert.ok(group.getObjectByName(`${landmark}--${part}`));
    assert.equal(group.getObjectByName('building-fixture-landmark--facade'), undefined);
    assert.equal(Boolean(group.getObjectByName('building-fixture-neighbor--facade')), makeOrdinary);
  }
});

test('Frontier Tower puts the neon City of Awe badge high on the live façade facing Sixth Street traffic', async () => {
  const name = 'frontier-tower';
  const entry = (await sceneEntries()).get(name);
  const text = await buildScene(name, entry);
  assert.doesNotMatch(text, /name frontier-tower--badge/);
  const scene = streamScene(name, text);
  const binding = tileBuilders.bindings(scene).find(({ config }) => config.idField === 'sf16_bldgid');
  const projection = localProjection(entry.config.origin);
  const ring = [[8, 17], [-10, -2], [1, -13], [11, -3], [8, 0], [19, 6], [8, 17]];
  const footprint = (id, shift) => ({
    type: 'Feature', properties: { sf16_bldgid: id, hgt_median_m: 57 },
    geometry: { type: 'Polygon', coordinates: [ring.map(([x, z]) => projection.wgs84([x + shift, z]))] },
  });
  const group = await binding.build({ features: [footprint('tower', 0), footprint('neighbor', 50)] },
    { origin: binding.config.origin, props: binding.props });
  assert.ok(group.getObjectByName('frontier-tower--shell'));
  assert.ok(group.getObjectByName('building-neighbor--facade'));
  assert.equal(group.getObjectByName('building-tower--facade'), undefined);
  const [x, z] = ring[5], [nextX, nextZ] = ring[6];
  const dx = nextX - x, dz = nextZ - z, length = Math.hypot(dx, dz);
  const [nx, nz] = [dz / length, -dx / length];
  const camera = entry.config.cameras.district;
  const [travelX, , travelZ] = camera.travel.end.map((value, i) => value - camera.position[i]);
  assert.ok((nx * travelX + nz * travelZ) / Math.hypot(travelX, travelZ) < -0.99);
  for (const part of ['ring', 'rays', 'lettering']) {
    const mesh = group.getObjectByName(`frontier-tower--badge-${part}`)?.children.find(child => child.isMesh);
    assert.ok(mesh);
    assert.ok(mesh.material.emissiveIntensity > 1);
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i) - x, pz = position.getZ(i) - z;
      const distance = nx * px + nz * pz;
      const across = (px * dx + pz * dz) / length ** 2;
      assert.ok(distance > 0 && distance < 0.12, 'badge sits just outside the wall facing the approach');
      assert.ok(across > 0.08 && across < 0.92, 'badge has horizontal clearance from both ends');
      assert.ok(position.getY(i) / 57 > 0.75 && position.getY(i) / 57 < 0.94, 'badge sits just below the roof');
    }
  }
  for (const window of ['windows', 'lit-windows']) {
    for (const side of [2, 4, 6]) assert.equal(group.getObjectByName(`frontier-tower--${window}-${side}`), undefined);
    for (const side of [1, 3, 5]) assert.ok(group.getObjectByName(`frontier-tower--${window}-${side}`));
  }
  const { parts } = frontierTowerModel({ rings: [ring.slice(0, -1)], base: 0, height: 57 });
  const badge = parts.filter(({ suffix }) => suffix.startsWith('badge-')).map(part => ({ ...part, name: part.suffix }));
  const baked = streamScene(name, serializeScene(entry.config, badge, camera, [], { commands: [] }));
  const glow = frame => evaluateFrame(baked, frame).value.objects.find(({ path }) => path === '/obj/badge-ring').material.emission;
  const bright = glow(0), dim = glow(Math.round(baked.fps / (2 * badge[0].emission.pulseHz)));
  assert.ok(dim[0] < bright[0] * 0.66 && dim[0] > bright[0] * 0.62);
});

test('Frontier Tower camera moves at constant eye height and looks at the mural', async () => {
  const name = 'frontier-tower';
  const entry = (await sceneEntries()).get(name);
  const scene = streamScene(name, await buildScene(name, entry));
  const camera = entry.config.cameras.district;
  for (const fraction of [0, 0.5, 1, 1.5]) {
    const frame = evaluateFrame(scene, camera.travel.seconds * scene.fps * fraction);
    assert.equal(frame.diagnostics, undefined);
    const { position, direction } = frame.value.cameras.find(({ path }) => path === `/obj/${camera.name}`).camera;
    const expected = camera.position.map((start, i) => start + (camera.travel.end[i] - start) * Math.min(1, fraction));
    position.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6));
    const towardMural = camera.target.map((coordinate, i) => coordinate - position[i]);
    const length = Math.hypot(...towardMural);
    direction.forEach((value, i) => assert.ok(Math.abs(value - towardMural[i] / length) < 1e-6));
  }
});

test('Frontier Tower angles share live layers and travel at a constant rate', async () => {
  const entries = await sceneEntries();
  for (const shot of ['helicopter', 'street-hero', 'rooftop-rise']) {
    const name = `frontier-tower-${shot}`;
    const entry = entries.get(name);
    const scene = streamScene(name, await buildScene(name, entry));
    assert.deepEqual(tileBuilders.bindings(scene).map(({ config }) => config.idField).sort(), ['cnn', 'sf16_bldgid']);
    const { name: cameraName, position: start, target, travel } = entry.config.cameras[entry.target];
    const samples = [0, 0.5, 1, 1.5].map(fraction => {
      const frame = evaluateFrame(scene, travel.seconds * scene.fps * fraction);
      assert.equal(frame.diagnostics, undefined);
      const { position, direction } = frame.value.cameras.find(({ path }) => path === `/obj/${cameraName}`).camera;
      const aim = target.map((coordinate, axis) => coordinate - position[axis]);
      direction.forEach((value, axis) => assert.ok(Math.abs(value - aim[axis] / Math.hypot(...aim)) < 1e-6));
      return position;
    });
    const distance = (a, b) => Math.hypot(...a.map((value, axis) => value - b[axis]));
    assert.ok(distance(samples[0], start) < 1e-5);
    assert.ok(Math.abs(distance(samples[0], samples[1]) - distance(samples[1], samples[2])) < 1e-5);
    assert.deepEqual(samples[2], samples[3]);
    if (shot === 'helicopter') {
      const angle = ([x, , z]) => Math.atan2(z - target[2], x - target[0]);
      assert.ok(Math.abs(angle(samples[2]) - angle(samples[0]) - travel.orbitDegrees * Math.PI / 180) < 1e-6);
      for (const sample of samples) {
        assert.equal(sample[1], start[1]);
        assert.ok(Math.abs(distance(sample, target) - distance(start, target)) < 1e-5);
      }
    } else {
      assert.ok(distance(samples[2], travel.end) < 1e-6);
    }
  }
});

test('Frontier Tower drive-through crosses Market at driver height and pans across three views', async () => {
  const name = 'frontier-tower-drive-through';
  const entry = (await sceneEntries()).get(name);
  const scene = streamScene(name, await buildScene(name, entry));
  assert.deepEqual(tileBuilders.bindings(scene).map(({ config }) => config.idField).sort(), ['cnn', 'sf16_bldgid']);
  const sample = seconds => {
    const frame = evaluateFrame(scene, Math.round(seconds * scene.fps));
    assert.equal(frame.diagnostics, undefined);
    return frame.value.cameras.find(({ path }) => path === '/obj/Sixth-Drive-Through').camera;
  };
  const approach = sample(7), passing = sample(10.5), crossing = sample(12.4), market = sample(13);
  const taylor = sample(15.5), lookBack = sample(18);
  const aimsAt = ({ position, direction }, target) => {
    const aim = target.map((coordinate, axis) => coordinate - position[axis]);
    assert.ok(direction.reduce((dot, value, axis) => dot + value * aim[axis], 0) / Math.hypot(...aim) > 0.99999);
  };
  assert.ok(approach.position[2] > 50 && approach.position[2] < 60);
  aimsAt(approach, [13, 38, 12.7]);
  assert.ok(passing.direction[0] < 0 && passing.direction[2] < 0, 'look up Sixth instead of into the tower');
  assert.deepEqual(crossing.position.map(Math.round), [-30, 3, -4]);
  assert.ok(market.position[0] < crossing.position[0], 'pan down Market after the crossing');
  aimsAt(market, [68, 10, -98]);
  assert.ok(taylor.position[0] < -50 && taylor.position[2] < -15);
  aimsAt(taylor, [-51, 7, -41]);
  aimsAt(lookBack, [2, 30, -7]);
  assert.ok(lookBack.direction[2] > 0, 'the camera looks back south after crossing Market');
  for (let seconds = 0; seconds <= 18; seconds++) assert.equal(sample(seconds).position[1], 2.6);
  assert.deepEqual(sample(20).position, lookBack.position);
});

test('Sutro Tower and the daytime bridge compile with live context and no show nodes', async () => {
  const entries = await sceneEntries();
  const fetchTile = async () => new Response(terrariumTile(() => 31));
  for (const [name, source, objects] of [
    ['sutro-tower', '3psu-pn9h', ['sutro-tower--truss-1', 'sutro-tower--antenna-3']],
    ['bay-bridge', 'ynuv-fyni', ['bay-west--deck', 'bay-east--deck']],
  ]) {
    const text = await buildScene(name, entries.get(name), { fetchTile });
    assert.doesNotMatch(text, /bay.lights|@wavegrid\/|^expr /im);
    const [binding] = tileBuilders.bindings(streamScene(name, text));
    assert.equal(new URL(binding.config.url).pathname, `/resource/${source}.geojson`);
    assert.ok(binding.props.settings.terrain.grid.heights.length);
    const frame = checkScene(name, text);
    for (const object of objects) assert.ok(frame.objects.some(({ path }) => path === `/obj/${object}`));
  }
});

test('Golden Gate Bridge has stepped towers and a northbound deck flyover in its overview scene', async () => {
  const name = 'golden-gate-bridge';
  const entry = (await sceneEntries()).get(name);
  const { scenes } = await executeDistrict(entry.graph, {}, { target: 'district', offline: true });
  const meshes = scenes.get('district').flatMap(layer => layer.meshes);
  const bridgeOptions = entry.graph.nodes.find(({ type }) => type === 'gen:bridge').props.find(({ name }) => name === 'options').value;
  const [{ start: southAnchor, end: northAnchor, deck }] = bridgeOptions.sections;
  const projection = localProjection(entry.config.origin);
  const [[sx, sz], [nx, nz]] = [southAnchor, northAnchor].map(point => projection.scene(projection.eastNorth(point)));
  const dx = nx - sx, dz = nz - sz, length = Math.hypot(dx, dz);
  for (const index of [2, 3]) {
    const tower = meshes.find(mesh => mesh.name === `golden-gate--support-${index}`);
    assert.ok(tower);
    const heights = new Set(tower.geometry.positions.filter((_, i) => i % 3 === 1));
    for (const height of [67, 125, 170, 205, 227]) assert.ok(heights.has(height));
    for (let i = 0; i < tower.geometry.positions.length; i += 3) {
      const [x, y, z] = tower.geometry.positions.slice(i, i + 3);
      if (y > deck.heightM) continue;
      const offset = Math.abs((x - sx) * dz - (z - sz) * dx) / length;
      assert.ok(offset >= deck.widthM / 2 - 1e-7, `${tower.name} reaches inside the deck at ${offset} m`);
    }
  }
  const scene = streamScene(name, await buildScene(name, entry, { offline: true }));
  assert.equal(scene.view.camera, '/obj/Overview');
  const { position: start, up: north, travel } = entry.config.cameras.district.additionalCameras[0];
  for (const fraction of [0, 0.5, 1, 1.5]) {
    const frame = evaluateFrame(scene, travel.seconds * scene.fps * fraction);
    assert.equal(frame.diagnostics, undefined);
    const { position, direction, up } = frame.value.cameras.find(({ path }) => path === '/obj/Deck-Flyover').camera;
    const expected = start.map((value, axis) => value + (travel.end[axis] - value) * Math.min(1, fraction));
    position.forEach((value, axis) => assert.ok(Math.abs(value - expected[axis]) < 1e-6));
    assert.ok(Math.hypot(direction[0], direction[1] + 1, direction[2]) < 1e-6);
    assert.ok(up.reduce((dot, value, axis) => dot + value * north[axis], 0) > 0.9999);
  }
});

test('static render can compile a streamed scene without its live tile bindings', async () => {
  const name = 'alamo-square';
  const entries = await sceneEntries();
  const text = await buildScene(name, entries.get(name), { flat: true });
  const path = `${name}.c3d`;
  assert.ok(compileScene({ path, text }).diagnostics);
  const result = compileScene({ path, text: withoutLiveTiles(text) });
  assert.equal(result.diagnostics, undefined);
  assert.deepEqual(checkScene(name, withoutLiveTiles(text)).objects, checkScene(name, text).objects);
});

test('static render recognizes a streamed scene after render options', async t => {
  const name = 'alamo-square';
  const entries = await sceneEntries();
  const text = await buildScene(name, entries.get(name), { flat: true });
  const dir = await mkdtemp(join(tmpdir(), 'sf-render-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const scene = join(dir, `${name}.c3d`);
  await writeFile(scene, text);
  const result = spawnSync(process.execPath, [renderScript, '--frames', '0-0', '--camera', 'label.c3d', scene],
    { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /render requires --out/);
});

test('static render forwards help and missing scene arguments to Constructive3D', () => {
  const cli = createRequire(import.meta.url).resolve('constructive-3d/cli.js');
  for (const args of [['--help'], []]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, 'render', ...args], { encoding: 'utf8' });
    const wrapped = spawnSync(process.execPath, [renderScript, ...args], { encoding: 'utf8' });
    assert.equal(wrapped.status, status);
    assert.equal(wrapped.stdout, stdout);
    assert.equal(wrapped.stderr, stderr);
  }
});

test('Alamo Square generates building geometry from a runtime-only feature in visible tiles', async t => {
  const entries = await sceneEntries();
  const entry = entries.get('alamo-square');
  const text = await buildScene('alamo-square', entry, { flat: true });
  assert.match(text, /^use @constructive-3d\/core$/m);
  assert.match(text, /geo:tileSource/);
  assert.doesNotMatch(text, /synthetic/);
  const scene = streamScene('alamo-square', text);
  assert.ok(scene.graph.nodes.some(({ type }) => type === 'c3d::tileSource'));
  assert.ok(scene.graph.nodes.some(({ type }) => type === 'sf::datasfLayer'));
  const binding = tileBuilders.bindings(scene).find(({ config }) => config.idField === 'sf16_bldgid');
  assert.equal(binding.sources.auxiliary.idField, 'cnn');
  const requests = [], hooks = [];
  const camera = new PerspectiveCamera(40, 1, 1, 400);
  camera.position.set(0, 70, 1500);
  camera.lookAt(0, 70, 2200);
  const root = new Group();
  const { promise: rendered, resolve: mounted, reject: failed } = Promise.withResolvers();
  const detach = attachTileBuilders({
    adapter: { scene: root, refitShadows() {}, addBoundsObject: () => () => {} },
    getRenderCamera: () => camera,
    addRenderHook(hook) { hooks.push(hook); return () => {}; },
    redraw() {
      let hasBuilding = false;
      root.traverse(({ name }) => { hasBuilding ||= name.includes('synthetic'); });
      if (hasBuilding) mounted();
    },
  }, scene, { bindings: () => [binding] }, {
    getViewportHeight: () => 720, onError: failed,
    fetch(url) {
      const { pathname, searchParams } = new URL(url);
      const where = searchParams.get('$where');
      const coordinates = where.match(/POLYGON \(\(([^)]+)\)\)/)[1].split(',').map(pair => pair.split(' ').map(Number));
      requests.push({ pathname, coordinates, limit: Number(searchParams.get('$limit')) });
      const [west, south] = coordinates[0], [east, north] = coordinates[2];
      if (pathname !== '/resource/ynuv-fyni.geojson'
        || !(-122.43365 >= west && -122.43365 <= east && 37.77725 >= south && 37.77725 <= north)) return collection([]);
      return collection([{ type: 'Feature', geometry: polygon, properties: { sf16_bldgid: 'synthetic', hgt_median_m: 12 } }]);
    },
  });
  t.after(detach);
  for (const hook of hooks) hook.beforeRender();
  assert.equal(requests.length, 0);
  camera.position.set(0, 125, 10);
  camera.lookAt(0, 0, 25);
  for (const hook of hooks) hook.beforeRender();
  await Promise.race([rendered, new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('No streamed Alamo Square building mounted')), 3000);
    t.after(() => clearTimeout(timer));
  })]);
  const [w, s, e, n] = entry.config.bbox;
  assert.ok(requests.some(({ pathname }) => pathname === '/resource/3psu-pn9h.geojson'));
  for (const { coordinates: [[west, south], , [east, north]], limit } of requests) {
    assert.ok(w <= west && west < east && east <= e && s <= south && south < north && north <= n);
    assert.ok(east - west < e - w && north - south < n - s);
    assert.ok(limit > 0);
  }
});

test('neighborhoods compile fills and outlines from a runtime-only feature', async () => {
  const entries = await sceneEntries();
  const text = await buildScene('sf-neighborhoods', entries.get('sf-neighborhoods'), { flat: true });
  const [binding] = tileBuilders.bindings(streamScene('sf-neighborhoods', text));
  assert.match(binding.config.url, /j2bu-swwd\.geojson/);
  const group = binding.build({ features: [{ type: 'Feature', geometry: polygon, properties: { nhood: 'Mission' } }] },
    { origin: binding.config.origin, props: binding.props });
  assert.ok(group.getObjectByName('neighborhood-fill'));
  assert.ok(group.getObjectByName('neighborhood-outline'));
});

test('neighborhood outlines follow ridge triangles between polygon vertices', async () => {
  const name = 'sf-neighborhoods';
  const entries = await sceneEntries();
  const text = await buildScene(name, entries.get(name), { flat: true });
  const [{ build, config: { origin }, props }] = tileBuilders.bindings(streamScene(name, text));
  const projection = localProjection([origin.lon, origin.lat]);
  const ring = [[-75, -50], [120, -50], [120, 50], [-75, 50], [-75, -50]]
    .map(point => projection.wgs84(point));
  const grid = { origin: [-100, -100], spacing: [100, 200], columns: 3, rows: 2,
    heights: [0, 100, 0, 0, 100, 0] };
  const group = build({ features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] },
    properties: { nhood: 'Mission' } }] }, { origin, props: { settings: { ...props.settings, terrain: { grid } } } });
  const heights = [], xs = [];
  group.traverse(object => {
    if (!object.isLine || object.parent.name !== 'neighborhood-outline') return;
    const points = object.geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      xs.push(points.getX(i));
      heights.push(points.getY(i));
    }
  });
  assert.ok(Math.max(...heights) > 100, `Expected the outline above the 100 m ridge, got ${Math.max(...heights)} m`);
  assert.ok(xs.every(x => Math.abs(x) <= 100.001));
});

test('a Victorian on a tile edge faces its street in the neighboring cell', { timeout: 3000 }, async t => {
  const name = 'alamo-square';
  const entries = await sceneEntries();
  const text = await buildScene(name, entries.get(name), { flat: true });
  const { config, sources, props } = tileBuilders.bindings(streamScene(name, text))
    .find(({ config }) => config.idField === 'sf16_bldgid');
  const [west, , east] = config.bounds;
  const seam = (west + east) / 2;
  const lot = [[seam - 0.00019, 37.7764], [seam - 0.00004, 37.7764],
    [seam - 0.00004, 37.77648], [seam - 0.00019, 37.77648]];
  const building = { type: 'Feature', properties: { sf16_bldgid: 'edge-house', hgt_median_m: 9 },
    geometry: { type: 'Polygon', coordinates: [[...lot, lot[0]]] } };
  const street = { type: 'Feature', properties: { cnn: 1 },
    geometry: { type: 'LineString', coordinates: [[seam + 0.00004, 37.7763], [seam + 0.00004, 37.7767]] } };
  const reader = feature => ({
    async *query([w, s, e, n]) {
      if (feature.geometry.coordinates.flat(feature === building ? 1 : 0)
        .some(([x, y]) => w <= x && x <= e && s <= y && y <= n)) yield [feature];
    },
  });
  const { promise, resolve, reject } = Promise.withResolvers();
  const loader = openQueryTiles(config, reader(building), {
    onChange(entries) {
      const entry = entries.find(({ data }) => data.features.length);
      if (entry) resolve(entry.data);
    },
    onError: reject,
  }, [{ name: 'auxiliary', config: sources.auxiliary, reader: reader(street) }]);
  t.after(() => loader.dispose());
  loader.updateView({ frustum: [[-1, 0, 0, 1000]], projection: { type: 'orthographic', pixelsPerMetre: 1 },
    maxScreenSpaceError: 16 });
  const { features, sources: { auxiliary } } = await promise;
  const { subgraph, target } = props.settings;
  const { scenes } = await executeDistrict(subgraph, {}, { target, offline: true, tileFeatures: {
    'building-footprints': features, 'street-centerlines': auxiliary,
  } });
  const { frontage } = scenes.get(target)[0].meshes.find(({ foundation }) => foundation?.frontage).foundation;
  const projection = localProjection([config.origin.lon, config.origin.lat]);
  const expected = lot.slice(1, 3).map(point => projection.scene(projection.eastNorth(point)));
  for (const point of expected) assert.ok(frontage.some(([x, z]) => Math.hypot(x - point[0], z - point[1]) < 0.01),
    `Expected east frontage toward the street; got ${JSON.stringify(frontage)}`);
});

test('architectural city compiles apron, double yellow markings and Cycles lighting', async () => {
  const entries = await sceneEntries();
  const name = 'city-builder-architectural';
  const text = await buildScene(name, entries.get(name), { offline: true });
  const frame = checkScene(name, text);
  assert.equal(frame.world.environment.kind, 'nishita');
  assert.equal(frame.world.environment.intensity, 0.115);
  assert.deepEqual(frame.pathTracing, { maxBounces: 12, diffuseBounces: 6, glossyBounces: 4, transmissionBounces: 8,
    clampDirect: 0, clampIndirect: 0 });
  assert.ok(frame.objects.some(({ path }) => path.endsWith('/terrain-apron')));
  assert.deepEqual(frame.objects.filter(({ path }) => path.includes('/centerline-paint-')).map(({ path }) => path),
    ['/obj/centerline-paint-1', '/obj/centerline-paint-2']);
});

test('Civic Center, Golden Gate Park, Embarcadero and Market Street stream live with no show rigs or ID lists', async () => {
  const entries = await sceneEntries();
  const fetchTile = async () => new Response(terrariumTile(() => 15));
  const forbidden = /five.frames|art.route|scene-naga|welcome|r-evolution|sculpture-slot|@wavegrid\/|includeIds|buildingIdsByProperty|201006\.0000/i;
  for (const [name, expectedIds] of [
    ['civic-center', ['cnn', 'cnn', 'objectid', 'objectid', 'objectid', 'objectid', 'sf16_bldgid', 'sf16_bldgid', 'treeid']],
    ['civic-center-regular', ['cnn', 'cnn', 'objectid', 'objectid', 'objectid', 'objectid', 'sf16_bldgid', 'sf16_bldgid', 'treeid']],
    ['golden-gate-park', ['canopy_id', 'cnn', 'objectid', 'objectid', 'sf16_bldgid', 'treeid']],
    ['embarcadero', ['cnn', 'sf16_bldgid', 'treeid']],
    ['market-street', ['cnn', 'objectid', 'sf16_bldgid', 'treeid']],
  ]) {
    const text = await buildScene(name, entries.get(name), { fetchTile });
    assert.doesNotMatch(text, forbidden, `${name} should not contain private show nodes or hardcoded ID lists`);
    const bindings = tileBuilders.bindings(streamScene(name, text));
    assert.deepEqual(bindings.map(({ config }) => config.idField).sort(), expectedIds, `${name} tile bindings`);
    assert.ok(bindings[0].props.settings.terrain.grid.heights.length);
    const frame = checkScene(name, text);
    assert.ok(frame.objects.length > 0);
  }
});

test('Embarcadero builds procedural plaza geometry, spatial Ferry Building landmark, and palm silhouettes', async () => {
  const entries = await sceneEntries();
  const entry = entries.get('embarcadero');
  const text = await buildScene('embarcadero', entry, { flat: true });
  const frame = checkScene('embarcadero', text);
  for (const object of ['embarcadero-plaza-concrete-apron', 'harry-bridges-plaza-base', 'embarcadero-bollard-1']) {
    assert.ok(frame.objects.some(({ path }) => path === `/obj/${object}`), `Missing ${object}`);
  }
  const bindings = tileBuilders.bindings(streamScene('embarcadero', text));
  const buildings = bindings.find(({ config }) => config.idField === 'sf16_bldgid');
  const [flon, flat] = [-122.393599, 37.795445];
  const footprint = (lon, lat, id) => ({
    type: 'Feature', properties: { sf16_bldgid: id, hgt_median_m: 15.2 },
    geometry: { type: 'Polygon', coordinates: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]
      .map(([x, y]) => [lon + x * 0.00008, lat + y * 0.00008])] },
  });
  const built = await buildings.build({
    features: [footprint(flon, flat, 'synthetic-ferry'), footprint(-122.396, 37.7935, 'synthetic-neighbor')],
  }, { origin: buildings.config.origin, props: buildings.props });
  assert.ok(built.getObjectByName('ferry-building--nave-roof'));
  assert.equal(built.getObjectByName('building-synthetic-ferry--facade'), undefined);
  assert.ok(built.getObjectByName('building-synthetic-neighbor--facade'));

  const trees = bindings.find(({ config }) => config.idField === 'treeid');
  const treeGroup = await trees.build({
    features: [{
      type: 'Feature',
      properties: { treeid: 'palm-1', species: 'Phoenix canariensis :: Canary Island Date Palm' },
      geometry: { type: 'Point', coordinates: [-122.3945, 37.7947] },
    }],
  }, { origin: trees.config.origin, props: trees.props });
  assert.ok(treeGroup.getObjectByName('tree-palm-palm-1'));
  assert.ok(treeGroup.getObjectByName('tree-palm-trunk-palm-1'));
});

test('Civic Center keeps plaza, Fulton Mall and UN Plaza detail out of the regular LOD tier', async () => {
  const entries = await sceneEntries();
  const objects = async name => checkScene(name, await buildScene(name, entries.get(name), { flat: true, offline: true }))
    .objects.map(({ path }) => path.replace('/obj/', ''));
  const high = await objects('civic-center');
  for (const name of ['plaza-paved-court', 'plaza-seats', 'helen-diller-north-deck', 'fulton-mall-stone-walk',
    'fulton-pioneer-monument-bronze', 'un-plaza-brick-promenade', 'un-plaza-simon-bolivar-bronze', 'tree-well-stone-rims']) {
    assert.ok(high.includes(name), `civic-center is missing ${name}`);
  }
  const regular = await objects('civic-center-regular');
  assert.ok(regular.includes('district-ground'));
  assert.ok(regular.some(name => name.startsWith('ground-cover-civic-lawn.p')), 'regular keeps the coarse cover outlines');
  assert.ok(!regular.some(name => /^(plaza|helen-diller|fulton|un-plaza|tree-well)-/.test(name)));
  assert.ok(!high.some(name => name.startsWith('ground-cover-')), 'plaza surfaces replace the coarse cover outlines');
});

test('Civic Center streams sidewalks, green bikeways, islands and Path of Gold lamps from DataSF', async () => {
  const entries = await sceneEntries();
  const text = await buildScene('civic-center-regular', entries.get('civic-center-regular'), { flat: true });
  const bindings = tileBuilders.bindings(streamScene('civic-center-regular', text));
  const find = (resource, pattern) => {
    const binding = bindings.find(({ config }) => config.url.includes(`/${resource}.geojson`) && (!pattern || pattern.test(new URL(config.url).searchParams.get('$where'))));
    assert.ok(binding, `${resource} binding`);
    return binding;
  };
  const build = (binding, features, sources) => binding.build({ features, sources },
    { origin: binding.config.origin, props: binding.props });
  const line = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
  const market = [[-122.4185, 37.7775], [-122.4140, 37.7811]];
  const polk = [[-122.4192, 37.7770], [-122.4198, 37.7805]];

  const lamps = await build(find('3psu-pn9h', /MARKET ST/), [line({ cnn: '1', streetname: 'MARKET ST', classcode: '2' }, market)]);
  assert.ok(lamps.getObjectByName('path-of-gold-posts'));
  assert.ok(lamps.getObjectByName('path-of-gold-lanterns'));

  const bikeways = await build(find('ygmz-vaxd', /GREEN PAINT/), [
    line({ objectid: '1', cnn: '2', streetname: 'POLK ST', dir: 'N', double: '0' }, polk),
  ]);
  assert.ok(bikeways.getObjectByName('green-bikeway-paint'));

  const sidewalks = find('4g86-grxu');
  assert.ok(sidewalks.sources?.auxiliary, 'sidewalks stream their street centerlines');
  const paving = await build(sidewalks, [line({ objectid: '1', cnn: '2', side: 'BOTH', sidewalk_f: '15' }, polk)],
    { auxiliary: [line({ cnn: '2', streetname: 'POLK ST', classcode: '4' }, polk)] });
  assert.ok(paving.getObjectByName('context-sidewalk-paving'));

  const ring = [[-122.4170, 37.7790], [-122.4168, 37.7790], [-122.4168, 37.7792], [-122.4170, 37.7790]];
  const islands = await build(find('emxt-b6yg', /ISLANDS/), [line({ objectid: '7' }, ring)]);
  assert.ok(islands.getObjectByName('traffic-island-7-1'));
});

test('Civic Center highlights buildings that overlap a landmark property perimeter without building ID lists', async () => {
  const entries = await sceneEntries();
  const text = await buildScene('civic-center', entries.get('civic-center'), { flat: true });
  const binding = tileBuilders.bindings(streamScene('civic-center', text))
    .find(({ config, sources }) => config.idField === 'sf16_bldgid' && sources?.auxiliary);
  assert.ok(binding, 'civic-center buildings binding with auxiliary landmarks');
  const box = (lon, lat, dx, dy) => [[
    [lon - dx, lat - dy], [lon + dx, lat - dy], [lon + dx, lat + dy], [lon - dx, lat + dy], [lon - dx, lat - dy],
  ]];
  const built = await binding.build({
    features: [{
      type: 'Feature',
      properties: { sf16_bldgid: 'synthetic-library', hgt_median_m: 22 },
      geometry: { type: 'Polygon', coordinates: box(-122.4158, 37.7791, 0.0005, 0.0003) },
    }],
    sources: {
      auxiliary: [{
        type: 'Feature',
        properties: { objectid: '3906', property_name: 'San Francisco Main Library' },
        // Small landscaped strip overlapping one corner of the building, not its center
        geometry: { type: 'Polygon', coordinates: box(-122.4162, 37.7793, 0.00012, 0.00008) },
      }],
    },
  }, { origin: binding.config.origin, props: binding.props });
  assert.ok(built.getObjectByName('san-francisco-main-library--facade'));
});

test('Civic Center lays authored ground cover over the public data and sprouts trees from it', async () => {
  const entries = await sceneEntries();
  const frame = checkScene('civic-center-regular', await buildScene('civic-center-regular', entries.get('civic-center-regular'), { flat: true, offline: true }));
  const names = frame.objects.map(({ path }) => path.replace('/obj/', ''));
  for (const [cover, patches] of [['paving', 2], ['brick-paving', 2], ['lawn', 4], ['sand', 2], ['playground', 2]]) {
    assert.equal(names.filter(name => name.startsWith(`ground-cover-civic-${cover}.p`)).length, patches, cover);
  }
  assert.ok(names.filter(name => name.startsWith('canopy-tree-')).length > 20);
  const materials = JSON.parse(await readFile(new URL('../materials/catalog.json', import.meta.url), 'utf8'));
  const { scenes } = await executeDistrict(entries.get('civic-center').graph, materials, { offline: true, target: 'scene-regular' });
  const covers = [...scenes.values()].flat().flatMap(layer => layer.meshes).filter(mesh => mesh.name.startsWith('ground-cover-'));
  const one = cover => covers.find(mesh => mesh.name.startsWith(`ground-cover-civic-${cover}.p`));
  assert.equal(one('sand').color, '#dcc188');
  assert.equal(one('playground').color, '#5f9aa8');
  assert.ok(one('paving').terrainOffset < one('lawn').terrainOffset && one('lawn').terrainOffset < 0.45,
    'covers keep their order on terrain, under the canopy');
});

test('ground cover patches are closed longitude-first rings', () => {
  const square = [[-122.4337, 37.7772], [-122.4336, 37.7772], [-122.4336, 37.7773], [-122.4337, 37.7772]];
  assert.deepEqual(groundCoverFeatures('example-lawn', 'lawn', [[square]]), [{
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [square] },
    properties: { id: 'example-lawn.p1', cover: 'lawn' },
  }]);
  assert.throws(() => groundCoverFeatures('example-lawn', 'lawn', [[square.slice(0, 3)]]), /Invalid ground cover patch 1/);
  assert.throws(() => groundCoverFeatures('Example', 'lawn', [[square]]), /dataset ID/);
});

test('Bay Bridge winter sunset scene streams live skyline landmarks with Nishita twilight lighting', async () => {
  const entries = await sceneEntries();
  const fetchTile = async () => new Response(terrariumTile(() => 25));
  const text = await buildScene('bay-bridge-sunset', entries.get('bay-bridge-sunset'), { fetchTile });
  assert.doesNotMatch(text, /bay.lights|@wavegrid\/|includeIds|buildingIdsByProperty|City of [S]an Francisco|^expr /im);
  const frame = checkScene('bay-bridge-sunset', text);
  assert.equal(frame.world.environment.kind, 'nishita');
  assert.ok(frame.world.environment.ozone > 1, 'twilight sky uses elevated ozone');
  assert.ok(frame.world.sun.elevation < 0 && frame.world.sun.elevation > -3, 'sun sits just below the horizon at 5:15 pm');
  assert.ok(frame.objects.some(({ path }) => path === '/obj/bay-west--deck'));
  assert.ok(frame.objects.some(({ path }) => path === '/obj/bridge-water'));

  const [binding] = tileBuilders.bindings(streamScene('bay-bridge-sunset', text));
  assert.equal(new URL(binding.config.url).pathname, '/resource/ynuv-fyni.geojson');
  assert.ok(binding.props.settings.terrain.grid.heights.length);

  const footprint = (lon, lat, id, heightM = 12) => ({
    type: 'Feature', properties: { sf16_bldgid: id, hgt_median_m: heightM },
    geometry: { type: 'Polygon', coordinates: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]
      .map(([x, y]) => [lon + x * 0.00018, lat + y * 0.00018])] },
  });
  const subdividedRing = (lon, lat, id, heightM) => {
    const pts = [];
    const r = 0.00018;
    const corners = [[-r, -r], [r, -r], [r, r], [-r, r]];
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = corners[i], [x1, y1] = corners[(i + 1) % 4];
      for (let s = 0; s < 10; s++) pts.push([lon + x0 + (x1 - x0) * (s / 10), lat + y0 + (y1 - y0) * (s / 10)]);
    }
    pts.push(pts[0]);
    return {
      type: 'Feature', properties: { sf16_bldgid: id, hgt_median_m: heightM },
      geometry: { type: 'Polygon', coordinates: [pts] },
    };
  };
  const built = await binding.build({
    features: [
      footprint(-122.396907, 37.789794, 'syn-salesforce'),
      footprint(-122.402777, 37.795203, 'syn-transamerica'),
      footprint(-122.395345, 37.789809, 'syn-fremont'),
      footprint(-122.403758, 37.792108, 'syn-555cal'),
      footprint(-122.40045, 37.792595, 'syn-345cal'),
      footprint(-122.392052, 37.786402, 'syn-rincon'),
      footprint(-122.398, 37.791, 'syn-neighbor', 88),
      subdividedRing(-122.399, 37.792, 'syn-subdivided', 96),
    ],
  }, { origin: binding.config.origin, props: binding.props });

  for (const part of [
    'salesforce-tower--shaft',
    'salesforce-tower--crown-ring',
    'salesforce-tower--crown-ring-glow',
    'salesforce-tower--ohana-floor-glow',
    'salesforce-tower--accent-ribs',
    'salesforce-tower--crown-canvas-blue',
    'salesforce-tower--crown-canvas-magenta',
    'salesforce-tower--crown-canvas-gold',
    'salesforce-tower--curtain-fins',
    'salesforce-tower--windows-warm',
    'transamerica-pyramid--shaft',
    'transamerica-pyramid--elevator-wings',
    'transamerica-pyramid--spandrel-ledges',
    'transamerica-pyramid--spire',
    'transamerica-pyramid--windows-warm',
    'transamerica-pyramid--crown-prism-rose',
    'transamerica-pyramid--crown-prism-emerald',
    'transamerica-pyramid--crown-prism-cyan',
    'transamerica-pyramid--crown-prism-violet',
    '181-fremont--diagrid',
    '181-fremont--spire',
    '181-fremont--lower-windows-warm',
    '555-california--bay-ribs',
    '555-california--t1-windows-warm',
    '345-california--twin-spires',
    '345-california--windows-warm',
    'one-rincon-hill--wind-crown',
    'one-rincon-hill--windows-warm',
    'building-syn-neighbor--facade',
  ]) {
    assert.ok(built.getObjectByName(part), `Missing ${part}`);
  }
  assert.ok(
    built.getObjectByName('building-syn-neighbor--windows-warm')
      || built.getObjectByName('building-syn-neighbor--windows-cool'),
    'Tall DataSF skyline neighbor should emit twilight lit windows',
  );
  assert.ok(
    built.getObjectByName('building-syn-subdivided--windows-warm')
      || built.getObjectByName('building-syn-subdivided--windows-cool'),
    'Tall DataSF building with short subdivided facade segments should still emit twilight lit windows',
  );
  const { buildPolygonTwilightWindows } = await import('../src/twilight-windows.mjs');
  const radius = 25;
  const curvedRing = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
  const curvedParts = buildPolygonTwilightWindows({ id: 'curved-tower', ring: curvedRing, base: 0, height: 90 });
  assert.ok(curvedParts.length > 0, 'Curved tower should emit twilight windows');
  for (const part of curvedParts) {
    const pos = part.geometry.positions;
    for (let i = 0; i < pos.length; i += 3) {
      const dist = Math.hypot(pos[i], pos[i + 2]);
      assert.ok(dist > radius + 0.05, `Curved wall window vertex (${dist.toFixed(3)}m) must stay outside wall radius ${radius}m`);
    }
  }
  for (const replaced of ['syn-salesforce', 'syn-transamerica', 'syn-fremont', 'syn-555cal', 'syn-345cal', 'syn-rincon']) {
    assert.equal(built.getObjectByName(`building-${replaced}--facade`), undefined, `${replaced} should be replaced by landmark`);
  }
});
