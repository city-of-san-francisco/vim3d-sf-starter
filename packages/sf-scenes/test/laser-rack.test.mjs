import assert from 'node:assert/strict';
import test from 'node:test';
import { presets } from '@wavegrid/layout/client';
import { Scene } from 'three';
import { createLaserBeams } from '../src/game-laser-rack.mjs';
import {
  aimFor, aimToward, createLaserShow, fixtureDirection, hsbToLinear, laserLooks, slewAim, traceBeam, LASER_RANGE,
} from '../src/laser-show.mjs';
import { CAR_TYPES, CarAsset, carLabel } from '../src/vehicles/car-asset.mjs';
import { ILLUMINATE_SPRINTER, LASER_RACK_LAYOUT, laserRackLayout } from '../src/vehicles/laser-rack.mjs';
import { buildVehicle } from '../src/vehicles/vehicle.mjs';

test('the Illuminate Sprinter is a drivable high-roof van with a 7×2 Wave Grid rack', () => {
  assert.ok(CAR_TYPES.includes(ILLUMINATE_SPRINTER));
  assert.equal(carLabel(ILLUMINATE_SPRINTER), 'Illuminate Sprinter');
  const van = buildVehicle({ archetype: ILLUMINATE_SPRINTER });
  const bare = buildVehicle({ archetype: 'high-roof-cargo-van', roof: 'none' });
  assert.equal(van.spec.body.lengthM, bare.spec.body.lengthM);
  assert.equal(LASER_RACK_LAYOUT, 'grid-7x2');
  const { layout, cols, rows, mounts } = van.laserRack;
  assert.deepEqual([layout, cols, rows, mounts.length], ['grid-7x2', 7, 2, 14]);
  const fixtures = presets['grid-7x2']().fixtures;
  mounts.forEach((mount, i) => {
    assert.equal(mount.index, fixtures[i].index);
    assert.ok(mount.position[1] > bare.stats.heightM, 'every laser sits above the roof');
  });
  const front = mounts.filter(({ row }) => row === 0), back = mounts.filter(({ row }) => row === 1);
  assert.ok(front.every(({ position }) => position[2] > back[0].position[2]), 'row 0 is the front row');
  const xs = front.map(({ position }) => position[0]);
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b), 'columns run across the roof in fixture order');
  assert.ok(van.meshes.some(({ name }) => name.endsWith('--laserLens')));
});

test('only the rack roof carries lasers, and the player asset exposes them', () => {
  assert.equal(buildVehicle({ archetype: 'high-roof-cargo-van' }).laserRack, undefined);
  assert.equal(buildVehicle({ archetype: 'sunset-sedan' }).laserRack, undefined);
  assert.equal(buildVehicle({ archetype: 'sunset-sedan', roof: 'laser-rack' }).laserRack.mounts.length, 14);
  const asset = new CarAsset({ type: 'coastal-convertible', occupants: false }, { doors: true });
  assert.equal(asset.model.laserRack, undefined);
  const model = asset.configure({ type: ILLUMINATE_SPRINTER, occupants: false }, { replace: true });
  assert.equal(model.laserRack.mounts.length, 14);
});

test('the rack runs Wave Grid looks that fit the 7×2 grid', () => {
  const layout = laserRackLayout();
  const looks = laserLooks(layout);
  assert.ok(looks.some(({ id }) => id === 'rainbow'));
  assert.ok(!looks.some(({ id }) => id === 'i-heart-sf'), 'bitmap art needs a 7×7 grid');
  assert.ok(!looks.some(({ kind, id }) => kind === 'scene' && id === 'off'));
  const show = createLaserShow(layout);
  assert.equal(show.look, 'animation:rainbow');
  for (let i = 0; i < 30; i++) show.step(1 / 30);
  const colors = show.colors();
  assert.equal(colors.length, 42);
  assert.ok(colors.some(value => value > 0.2), 'the rainbow is lit');
  show.setLook('scene:gold');
  for (let i = 0; i < 60; i++) show.step(1 / 30);
  const [r, g, b] = show.colors();
  assert.ok(r > b && g > b, 'gold is warm');
  assert.throws(() => show.setLook('animation:nope'), /Unknown laser look/);
  show.cycle();
  assert.notEqual(show.look, 'scene:gold');
});

test('hsb converts to linear rgb', () => {
  assert.deepEqual(hsbToLinear(0, 100, 100), [1, 0, 0]);
  assert.deepEqual(hsbToLinear(120, 0, 0), [0, 0, 0]);
  const [r, g, b] = hsbToLinear(240, 100, 50);
  assert.ok(r === 0 && g === 0 && b > 0.2 && b < 0.22);
});

test('the rack points forward, fans out and turns toward the cursor at a limited rate', () => {
  const forward = aimFor('forward', 0);
  const [x, y, z] = fixtureDirection({ u: 0.5, v: 0.5 }, forward);
  assert.ok(z > 0.99 && y > 0 && Math.abs(x) < 1e-9);
  const left = fixtureDirection({ u: 0, v: 0 }, forward), right = fixtureDirection({ u: 1, v: 0 }, forward);
  assert.ok(left[0] < 0 && right[0] > 0, 'the columns fan out across the road');
  assert.ok(fixtureDirection({ u: 0.5, v: 1 }, forward)[1] > fixtureDirection({ u: 0.5, v: 0 }, forward)[1]);
  const behind = aimToward([0, 0, -10]);
  assert.ok(Math.abs(Math.abs(behind.yaw) - Math.PI) < 1e-9);
  assert.ok(aimToward([0, 100, 1]).pitch <= 1.35);
  assert.deepEqual(aimFor('cursor', 0, behind), behind);
  assert.deepEqual(aimFor('cursor', 0), forward, 'with no cursor yet the rack holds forward');
  const moved = slewAim(forward, { yaw: 1, pitch: 0.1 }, 0.1, 2);
  assert.ok(Math.abs(moved.yaw - 0.2) < 1e-9);
  const across = slewAim({ yaw: 3, pitch: 0 }, { yaw: -3, pitch: 0 }, 0.1, 2);
  assert.ok(Math.abs(across.yaw - (3.2 - 2 * Math.PI)) < 1e-9, 'turns the short way round');
});

test('beams stop where they meet the ground and fly on into open air', () => {
  const flat = () => 0;
  const down = traceBeam([0, 3, 0], [0, -Math.SQRT1_2, Math.SQRT1_2], flat);
  assert.ok(down.hit && Math.abs(down.length - 3 * Math.SQRT2) < 0.1);
  const up = traceBeam([0, 3, 0], [0, 0.2, 0.98], flat, 400);
  assert.deepEqual(up, { length: 400, hit: false });
  const hill = traceBeam([0, 3, 0], [0, 0, 1], (x, z) => z > 50 ? 10 : 0);
  assert.ok(hill.hit && hill.length > 49 && hill.length < 56);
  assert.equal(traceBeam([0, 3, 0], [0, -1, 0], () => undefined, 100).hit, false);
});

test('beams fly at least three miles and are never clipped by the far plane', () => {
  assert.ok(LASER_RANGE >= 3 * 1609.344);
  const level = traceBeam([0, 3, 0], [0, 0, 1], () => 0);
  assert.deepEqual(level, { length: LASER_RANGE, hit: false });
  const ridge = traceBeam([0, 3, 0], [0, 0, 1], (x, z) => z > 4000 ? 50 : 0);
  assert.ok(ridge.hit && ridge.length > 3999 && ridge.length < 4001, `ridge at ${ridge.length}`);
  let samples = 0;
  traceBeam([0, 3, 0], [0, 0.1, 0.995], () => (samples++, 0));
  assert.ok(samples < 120, `a rising beam stops sampling above the ground, took ${samples}`);
  for (const mesh of createLaserBeams(1).group.children) {
    const shader = mesh.material.vertexShader;
    assert.match(shader, /if \(gl_Position\.w > 0\.0\) gl_Position\.z = min\(gl_Position\.z, gl_Position\.w/, 'pins in front of the camera only');
    assert.match(shader, /USE_REVERSED_DEPTH_BUFFER[\s\S]*max\(gl_Position\.z, gl_Position\.w \* 1e-6\)/, 'pins to the reversed far plane');
  }
});

test('the beam meshes hold one ribbon and two glows per laser and render in the plain and fog renderers', () => {
  for (const solid of [false, true]) {
    const beams = createLaserBeams(14, { solid });
    const scene = new Scene();
    scene.add(beams.group);
    const [ribbons, glows] = beams.group.children;
    assert.equal(ribbons.geometry.instanceCount, 14);
    assert.equal(glows.geometry.instanceCount, 28);
    assert.equal(ribbons.material.depthWrite, solid, 'only the fog renderer needs beam depth');
    assert.equal('SOLID' in (ribbons.material.defines ?? {}), solid);
    beams.setBeam(3, [1, 2, 3], [4, 5, 6], [1, 0, 0]);
    beams.commit();
    assert.deepEqual([...ribbons.geometry.getAttribute('iEnd').array.slice(9, 12)], [4, 5, 6]);
    beams.dispose();
    assert.equal(scene.children.length, 0);
  }
});
