import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { landmarkPose } from '../scenes/sf-route-tween/city.mjs';
import { landmarks, project } from '../scenes/sf-route-tween/map-config.mjs';
import map from '../scenes/sf-route-tween/map.json' with { type: 'json' };
import { compileRig, poseAt } from '../scenes/sf-route-tween/motion.mjs';
import { findRoute, makeRail, sampleRail, speedAt, speedProfile, streetRoute, terrainHeight } from '../scenes/sf-route-tween/route.mjs';
import { extent, scanline } from '../src/geometry.mjs';

const text = readFileSync(new URL('../scenes/sf-route-tween/sf-route-tween.vim3d', import.meta.url), 'utf8');
const path = makeRail([[0, 0], [240, 0], [240, 240]], () => 0.25);
const rig = compileRig(text, path);
const a = { eye: [0, 25, -40], target: [0, 10, 0] };
const b = { eye: [310, 45, 240], target: [240, 22, 240] };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);

test('offline graph finds real drivable streets in both directions for every landmark pair', () => {
  for (const from of landmarks) for (const to of landmarks) {
    if (from === to) continue;
    const route = streetRoute(from.access, to.access);
    assert.equal(route.source, 'offline');
    assert.ok(route.points.length >= 2, `${from.name} → ${to.name}`);
    for (const [p, [x, z]] of [[route.points[0], project(from.access)], [route.points.at(-1), project(to.access)]]) {
      assert.ok(Math.hypot(p[0] - x, p[1] - z) < 150, `${from.name} → ${to.name} endpoint`);
    }
  }
  const [from, , to] = landmarks;
  const route = streetRoute(from.access, to.access);
  assert.ok(route.streets.includes('MARKET ST'));
  assert.ok(route.streets.includes('SANSOME ST'));
  assert.notDeepEqual(streetRoute(to.access, from.access).points, route.points.toReversed());
});

test('live OSRM streets are projected and malformed, unavailable, and offline requests fall back', async () => {
  const [{ access: from }, { access: to }] = landmarks;
  const live = await findRoute(from, to, { fetchRoute: async url => {
    assert.match(url, /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\//);
    assert.ok(url.includes('geometries=geojson'));
    return { ok: true, json: async () => ({ code: 'Ok', routes: [{
      geometry: { coordinates: [from, to] }, legs: [{ steps: [{ name: 'Embarcadero' }] }],
    }] }) };
  } });
  assert.deepEqual(live, { source: 'live', points: [project(from), project(to)], streets: ['Embarcadero'] });
  for (const fetchRoute of [async () => ({ ok: false, status: 503 }), async () => ({ ok: true, json: async () => ({ code: 'NoRoute' }) })]) {
    assert.deepEqual(await findRoute(from, to, { fetchRoute }), streetRoute(from, to));
  }
  let requests = 0;
  assert.equal((await findRoute(from, to, { offline: true, fetchRoute: async () => requests++ })).source, 'offline');
  assert.equal(requests, 0);
});

test('Spec 2 teleport jumps between two poses without an intermediate frame', () => {
  const start = poseAt(rig, path, a, b, 'teleport', 0);
  const end = poseAt(rig, path, a, b, 'teleport', 1 / 60);
  assert.equal(start.progress, 0);
  assert.deepEqual(start.eye, a.eye);
  assert.deepEqual(start.target, a.target);
  assert.equal(end.progress, 1);
  end.eye.forEach((coordinate, axis) => close(coordinate, b.eye[axis]));
  assert.deepEqual(end.target, b.target);
});

test('Spec 2 skyline hop follows sin(πu), peaking at the midpoint and landing on the destination', () => {
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const { eye, progress } = poseAt(rig, path, a, b, 'hop', u);
    close(progress, u);
    close(eye[1], (1 - u) * a.eye[1] + u * b.eye[1] + 360 * Math.sin(Math.PI * u));
  }
});

test('cameraProgress follows route distance and the Spec 2 ref target looks through the bend', () => {
  const pose = poseAt(rig, path, a, b, 'drive', 0.48);
  const [x, y, z] = sampleRail(path, 0.48);
  assert.deepEqual(pose.eye, [x, y + 8, z]);
  close(pose.progress, 0.48);
  close(pose.target[0], 240);
  assert.ok(pose.target[2] > z);
  assert.deepEqual(poseAt(rig, path, a, b, 'drive', 1).target, b.target);
});

test('speed ramp slows at turns and landmarks and finishes with a continuous destination orbit', () => {
  const { length, turns } = path;
  assert.ok(speedAt(240, length, turns) < speedAt(115, length, turns));
  assert.ok(speedAt(240, length, turns) < speedAt(240, length, [{ metres: 240, angle: 0.45 }]));
  assert.ok(speedAt(115, length, turns, [115]) < speedAt(115, length, turns));
  assert.ok(speedAt(length, length, turns) < speedAt(365, length, turns));
  const { progress } = speedProfile(path);
  assert.equal(progress(0), 0);
  assert.equal(progress(1), 1);
  for (let i = 1; i <= 100; i++) assert.ok(progress(i / 100) > progress((i - 1) / 100));
  const arrival = poseAt(rig, path, a, b, 'ramp', 1);
  const orbit = poseAt(rig, path, a, b, 'ramp', 1, 1);
  assert.ok(Math.hypot(...poseAt(rig, path, a, b, 'ramp', 1, 0.001).eye.map((n, i) => n - arrival.eye[i])) < 0.01);
  assert.notDeepEqual(arrival.eye, orbit.eye);
  assert.deepEqual(orbit.target, b.target);
});

test('offline arrival orbits clear the city footprints for all landmark destinations', () => {
  const buildings = map.buildings.map(([height, ring]) => ({
    bounds: extent(ring), ring, roof: height + Math.min(...ring.map(point => Math.max(0.25, terrainHeight(...point)))),
  }));
  for (const from of landmarks) for (const to of landmarks) {
    if (from === to) continue;
    const path = makeRail(streetRoute(from.access, to.access).points);
    const rig = compileRig(text, path);
    const a = landmarkPose(from), b = landmarkPose(to);
    for (let i = 0; i <= 120; i++) {
      const [x, y, z] = poseAt(rig, path, a, b, 'ramp', 1, i / 120).eye;
      const hit = buildings.find(({ bounds: [l, t, r, b], ring, roof }) =>
        y < roof + 1 && l <= x && x <= r && t <= z && z <= b
          && scanline([ring], z).some(([l, r]) => l <= x && x <= r));
      assert.equal(hit, undefined, `${from.name} → ${to.name} orbit at ${i}/120`);
    }
  }
});
