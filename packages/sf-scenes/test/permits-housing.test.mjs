import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Constructive3DCommandPalette, Constructive3DThreeScene, Constructive3DViewControls } from '@constructive-3d/threejs';
import { Vector3 } from 'three';
import { HousingViewControls } from '../src/permits/viewer.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

const name = 'sf-permits-housing';
const coordinates = [-122.402, 37.784];
const collection = features => Response.json({ type: 'FeatureCollection', features });
const feature = (geometry, properties) => ({ type: 'Feature', geometry, properties });
const permit = (record_id, units, block = '001') => feature({ type: 'Point', coordinates }, {
  record_id, block, lot: '001', status: 'issued', proposed_units: units, existing_units: '4',
});

test('the housing scene loads bounded snapshots and seats both marker types on real footprints', async () => {
  const entry = (await sceneEntries()).get(name);
  const requests = new Set();
  const ring = [[-122.4025, 37.7835], [-122.4015, 37.7835], [-122.4015, 37.7845],
    [-122.4025, 37.7845], [-122.4025, 37.7835]];
  const text = await buildScene(name, entry, {
    fetchTile: async () => new Response(terrariumTile(col => 31 + col / 4)),
    fetchPage: async ({ pathname, searchParams: query }) => {
      assert.ok(!requests.has(pathname), `Unexpected repeat query: ${pathname}`);
      requests.add(pathname);
      switch (pathname) {
        case '/resource/p4e4-a5a7.geojson':
          assert.equal(query.get('$select'), 'location,record_id,block,lot,status,proposed_units,existing_units');
          assert.match(query.get('$where'), /within_box\(location,37\.791,-122\.424,37\.76,-122\.393\)/);
          assert.match(query.get('$where'), /filed_date >= '2024-01-01T00:00:00'/);
          assert.match(query.get('$where'), /permit_type IN \('1','2'\)/);
          assert.match(query.get('$where'), /proposed_units - coalesce\(existing_units,0\) >= 3/);
          assert.equal(query.get('$limit'), '160');
          assert.equal(query.get('$order'), '(proposed_units - coalesce(existing_units,0)) DESC,filed_date DESC,record_id');
          return collection([permit('first', '29'), permit('repeat', '20'), permit('small', '5', '002')]);
        case '/resource/aaxw-2cb8.json':
          assert.equal(query.get('$select'), 'longitude,latitude,:id AS source_id,project_status,mohcd_affordable_units');
          assert.match(query.get('$where'), /mohcd_affordable_units > 0/);
          assert.match(query.get('$where'), /longitude between -122\.424 and -122\.393 AND latitude between 37\.76 and 37\.791/);
          assert.equal(query.get('$limit'), '80');
          assert.equal(query.get('$order'), 'mohcd_affordable_units DESC,source_id');
          return Response.json([{ longitude: String(coordinates[0]), latitude: String(coordinates[1]),
            source_id: 'row-site', project_status: 'Construction', mohcd_affordable_units: '100' }]);
        case '/resource/ynuv-fyni.geojson':
          return collection([feature({ type: 'Polygon', coordinates: [ring] }, { sf16_bldgid: 'test', hgt_median_m: '80' })]);
        case '/resource/3psu-pn9h.geojson':
          return collection([]);
        default:
          assert.fail(`Unexpected feed: ${pathname}`);
      }
    },
  });
  checkScene(name, text);
  assert.equal(requests.size, 4);
  assert.match(text, /add \/geo\/district-ground geo:heightfield/);
  assert.match(text, /add \/geo\/sf-horizon geo:mesh/);
  assert.match(text, /add \/geo\/sunset geo:mesh/);
  function base(id, height) {
    const match = text.match(new RegExp(`add /geo/${id} geo:extrude\\nset footprint .+\\nset height ${height}\\nset base ([^\\n]+)`));
    assert.ok(match, `Expected ${id} extrude with height ${height}`);
    return Number(match[1]);
  }
  const roof = base('building-test--facade', 80) + 80;
  assert.notEqual(roof, 80);
  assert.equal(base('permit--first', 54), roof);
  assert.equal(base('permit--first--base', 2.5), roof);
  assert.equal(base('housing--site', 108), roof);
  assert.doesNotMatch(text, /permit--(?:repeat|small)|geo:tileSource/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/p4e4-a5a7/);
  assert.match(text, /https:\/\/data.sf.gov\/d\/aaxw-2cb8/);
});

test('all five views compile offline without fetching source data or terrain', async () => {
  const entries = await sceneEntries();
  const unexpectedFetch = () => assert.fail('An offline scene must not fetch');
  for (const [scene, camera] of [[name, 'Housing-Overview'], [`${name}-soma`, 'SoMa'], [`${name}-mission`, 'Mission'],
    [`${name}-hero`, 'Downtown-Hero'], [`${name}-waterfront`, 'Waterfront-Corridor']]) {
    const text = await buildScene(scene, entries.get(scene), {
      offline: true, fetchPage: unexpectedFetch, fetchTile: unexpectedFetch,
    });
    checkScene(scene, text);
    assert.match(text, new RegExp(`^view camera ${camera}$`, 'm'));
    assert.doesNotMatch(text, /permit--|housing--|sf-horizon|geo:tileSource/);
  }
});

test('Downtown Hero navigation ignores the backdrop without hiding it', async () => {
  const hero = `${name}-hero`;
  const entry = (await sceneEntries()).get(hero);
  const { position, target } = entry.config.cameras[entry.target];
  const tile = terrariumTile(() => 12);
  const text = await buildScene(hero, entry, {
    fetchTile: async () => new Response(tile),
    fetchPage: async ({ pathname }) => pathname.endsWith('.json') ? Response.json([]) : collection([]),
  });
  const adapter = new Constructive3DThreeScene();
  adapter.applyFrameSnapshot(checkScene(hero, text));
  assert.ok(adapter.getObject('/obj/sunset').visible);
  assert.ok(adapter.getObject('/obj/sf-horizon').visible);
  const camera = adapter.getCamera('/obj/Downtown-Hero');
  const element = Object.assign(new EventTarget(), {
    style: {}, clientHeight: 540, focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
  });
  let renderHook;
  const player = {
    adapter, getRenderCamera: () => camera, setViewCamera() {},
    addRenderHook: hook => { renderHook = hook; return () => { renderHook = undefined; }; },
    redraw: () => renderHook?.beforeRender(),
  };
  const stockControls = new Constructive3DViewControls(player, element, { keyTarget: element });
  try {
    assert.equal(stockControls.pick(480, 80), '/obj/sunset');
    assert.equal(stockControls.pick(480, 265), '/obj/sf-horizon');
  } finally {
    stockControls.dispose();
  }
  const controls = new HousingViewControls(player, element, { keyTarget: element });
  try {
    assert.equal(controls.pick(480, 265), undefined);
    let menu;
    controls.on('menu', request => { menu = controls.menuItems(request.path); });
    for (const type of ['pointerdown', 'pointerup']) {
      element.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { button: 2, clientX: 480, clientY: 80 }));
    }
    assert.equal(menu?.[0].label, 'Frame scene');
    element.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -100, deltaMode: 0 }));
    const view = controls.getView();
    const stop = new Vector3(...target);
    stop.y += camera.position.y - position[1];
    const forward = stop.clone().sub(camera.position).normalize();
    const moved = new Vector3(...view.position).sub(camera.position).dot(forward);
    assert.ok(moved > 0 && moved < camera.position.distanceTo(stop), `dolly distance: ${moved}`);
    assert.ok(new Vector3(...view.target).distanceTo(stop) < 350, `orbit target: ${view.target}`);
    const palette = new Constructive3DCommandPalette({ controls, history: null });
    for (const name of ['sunset', 'sf-horizon']) {
      const object = adapter.getObject(`/obj/${name}`);
      assert.ok(object.visible);
      assert.ok((await palette.run(`hide ${name}`)).ok);
      assert.equal(object.visible, false);
      controls.frameScene();
      assert.equal(object.visible, false);
      assert.ok((await palette.run(`show ${name}`)).ok);
      assert.equal(object.visible, true);
    }
  } finally {
    controls.dispose();
    adapter.dispose();
  }
});
