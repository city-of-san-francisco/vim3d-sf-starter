import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Plane, Scene, Vector3 } from 'three';

import {
  buildSectionPlanes,
  createDrawingStyle,
  createPaperTonePlugin,
  DRAWING_PRESET_NAMES,
  DRAWING_PRESETS,
  resolveDrawingPreset,
} from '../src/drawing/style.mjs';
import {
  createCameraForView,
  deriveDefaultViews,
  formatDrawingHash,
  parseDrawingState,
  updateCameraAspect,
} from '../src/drawing/views.mjs';

test('drawing presets resolve by name and allow custom overrides', () => {
  assert.deepEqual(DRAWING_PRESET_NAMES, ['architectural', 'blueprint', 'ink']);
  assert.equal(resolveDrawingPreset('architectural'), DRAWING_PRESETS.architectural);
  assert.equal(resolveDrawingPreset('blueprint').background, 0x10233d);
  assert.throws(() => resolveDrawingPreset('nonexistent'), /Unknown drawing preset/);

  const custom = resolveDrawingPreset({
    base: 'ink',
    background: 0xf0f0f0,
    paperTones: { wall: 0xdddddd },
  });
  assert.equal(custom.background, 0xf0f0f0);
  assert.equal(custom.paperTones.wall, 0xdddddd);
  assert.equal(custom.paperTones.water, DRAWING_PRESETS.ink.paperTones.water);
});

test('buildSectionPlanes builds horizontal cut and arbitrary vertical cutaway planes', () => {
  assert.equal(buildSectionPlanes().length, 0);
  const planes = buildSectionPlanes({
    cutY: 12.5,
    clip: [
      { normal: [-1, 0, 0], through: [10, 0, 0] },
      new Plane(new Vector3(0, 0, -1), 5),
    ],
  });
  assert.equal(planes.length, 3);
  assert.deepEqual([planes[0].normal.x, planes[0].normal.y, planes[0].normal.z, planes[0].constant], [0, -1, 0, 12.5]);
  assert.equal(planes[1].distanceToPoint(new Vector3(10, 4, 2)), 0);
  assert.equal(planes[1].distanceToPoint(new Vector3(8, 0, 0)), 2);
  assert.equal(planes[2].constant, 5);
});

test('createPaperTonePlugin swaps scene mesh materials and restores originals cleanly', () => {
  const scene = new Scene();
  const wallOrig = new MeshStandardMaterial({ color: 0xff0000 });
  const waterOrig = new MeshStandardMaterial({ color: 0x0000ff });
  const accentOrig = new MeshStandardMaterial({ color: 0x00ff00 });
  const helperOrig = new MeshStandardMaterial({ color: 0xffffff });

  const wallGroup = new Group();
  wallGroup.name = '/obj/city-hall--wall';
  const wall = new Mesh(new BoxGeometry(1, 1, 1), wallOrig);
  wallGroup.add(wall);

  const water = new Mesh(new BoxGeometry(1, 1, 1), waterOrig);
  water.name = '/obj/bay-water';

  const accent = new Mesh(new BoxGeometry(1, 1, 1), accentOrig);
  accent.name = '/obj/zoning-highlight';

  const worldGroup = new Group();
  worldGroup.userData.constructive3dWorld = true;
  const worldMesh = new Mesh(new BoxGeometry(1, 1, 1), helperOrig);
  worldGroup.add(worldMesh);

  scene.add(wallGroup, water, accent, worldGroup);

  const plugin = createPaperTonePlugin({
    tones: DRAWING_PRESETS.architectural.paperTones,
    preserve: [/zoning/],
  });

  plugin.beforeScene({ scene });
  assert.notEqual(wall.material, wallOrig);
  assert.equal(wall.material.color.getHex(), DRAWING_PRESETS.architectural.paperTones.wall);
  assert.notEqual(water.material, waterOrig);
  assert.equal(water.material.color.getHex(), DRAWING_PRESETS.architectural.paperTones.water);
  assert.equal(accent.material, accentOrig, 'preserved layer keeps authored material');
  assert.equal(worldMesh.material, helperOrig, '@world furniture is untouched');

  plugin.afterScene({ scene });
  assert.equal(wall.material, wallOrig);
  assert.equal(water.material, waterOrig);

  plugin.setEnabled(false);
  plugin.beforeScene({ scene });
  assert.equal(wall.material, wallOrig, 'disabled paper plugin leaves materials untouched');
  plugin.dispose();
});

test('createDrawingStyle composes studio, paper, section-cut, and outline plugins', () => {
  const style = createDrawingStyle({
    preset: 'architectural',
    cutY: 8,
    overOffset: 2.3,
    overheadMatch: /canopy|beam/,
    dashMatch: /inferred/,
  });
  assert.equal(style.plugin.needsHdr, true);
  assert.equal(style.plugin.overrides?.authoredLights, true);
  assert.equal(style.plugin.overrides?.sky, true);
  assert.equal(style.section.getPlanes().length, 1);
  assert.equal(style.section.getPlanes()[0].constant, 8);

  style.setCutHeight(null);
  assert.equal(style.section.getPlanes().length, 0);

  style.setClipPlanes([{ normal: [-1, 0, 0], through: [0, 0, 0] }]);
  assert.equal(style.section.getPlanes().length, 1);

  style.setPreset('blueprint');
  assert.equal(style.getState().preset, 'blueprint');

  style.setPaperMode(false);
  assert.equal(style.getState().paperMode, false);

  style.setOutlineEnabled(false);
  assert.equal(style.getState().outlineEnabled, false);

  style.dispose();
});

test('deriveDefaultViews and camera helpers produce north-up plan, axon-cut, and cutaway views', () => {
  const bounds = new Box3(new Vector3(-100, 0, -80), new Vector3(100, 40, 80));
  const views = deriveDefaultViews(bounds);
  const byId = Object.fromEntries(views.map(v => [v.id, v]));

  assert.ok(byId['axon-cut']);
  assert.ok(byId.plan);
  assert.ok(byId.cutaway);
  assert.ok(byId.elevation);
  assert.ok(byId.scene);

  assert.equal(byId.plan.kind, 'ortho');
  assert.deepEqual(byId.plan.up, [0, 0, -1]);
  assert.equal(typeof byId.plan.cut, 'number');
  assert.equal(byId.elevation.cut, null);
  assert.equal(byId.cutaway.kind, 'perspective');
  assert.equal(byId.cutaway.clip.length, 1);

  const planCam = createCameraForView(byId.plan, 1280, 720);
  assert.equal(planCam.isOrthographicCamera, true);
  assert.ok(Math.abs((planCam.right - planCam.left) / (planCam.top - planCam.bottom) - 1280 / 720) < 1e-6);

  updateCameraAspect(planCam, byId.plan, 800, 800);
  assert.ok(Math.abs((planCam.right - planCam.left) - (planCam.top - planCam.bottom)) < 1e-6);

  const cutCam = createCameraForView(byId.cutaway, 1280, 720);
  assert.equal(cutCam.isPerspectiveCamera, true);
  assert.equal(cutCam.fov, 31);
});

test('parseDrawingState and formatDrawingHash round-trip viewer state', () => {
  const parsed = parseDrawingState('#view=plan&preset=blueprint&cut=14.5&paper=0&outline=0&shot=1&dpr=2');
  assert.deepEqual(parsed, {
    view: 'plan',
    preset: 'blueprint',
    cut: 14.5,
    paper: false,
    outline: false,
    shot: true,
    dpr: 2,
  });

  const hash = formatDrawingHash(parsed);
  assert.deepEqual(parseDrawingState(hash), parsed);
  assert.equal(parseDrawingState('#cut=off').cut, null);
});

test('view.mjs validates --drawing CLI flags', () => {
  const viewScript = fileURLToPath(new URL('../src/view.mjs', import.meta.url));
  const badPreset = spawnSync(process.execPath, [viewScript, 'dist/alamo-square.c3d', '--drawing', '--preset', 'neon-glow'], { encoding: 'utf8' });
  assert.notEqual(badPreset.status, 0);
  assert.match(badPreset.stderr, /Unknown drawing preset/);

  const missingDrawing = spawnSync(process.execPath, [viewScript, 'dist/alamo-square.c3d', '--preset', 'blueprint'], { encoding: 'utf8' });
  assert.notEqual(missingDrawing.status, 0);
  assert.match(missingDrawing.stderr, /require --drawing/);

  const conflict = spawnSync(process.execPath, [viewScript, 'dist/alamo-square.c3d', '--drawing', '--explore'], { encoding: 'utf8' });
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /Choose only one of --game, --explore, or --drawing/);
});
