import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileScene, evaluateFrame } from '@constructive-3d/core';
import { buildScene, sceneEntries } from '../src/scene.mjs';

const name = 'bart-market-street';

test('BART scene compiles offline without requesting any data', async () => {
  const text = await buildScene(name, (await sceneEntries()).get(name), {
    offline: true, fetchPage: () => assert.fail('Unexpected live request'),
    loadCorridor: () => assert.fail('Unexpected transit request'),
  });
  assert.doesNotMatch(text, /name (tr-|rail-)|geo:tileSource/);
  assert.ok(compileScene({ path: name, text }).value);
});

test('live BART scene builds rail and entrance geometry and animates the train through a bend', async () => {
  const coordinates = [[-122.397, 37.793], [-122.382, 37.815], [-122.295, 37.805]];
  const segment = { from: 'EMBR', to: 'WOAK', coordinates };
  const text = await buildScene(name, (await sceneEntries()).get(name), {
    loadCorridor: async () => ({
      stations: [
        { id: 'EMBR', name: 'Embarcadero', coordinate: coordinates[0] },
        { id: 'WOAK', name: 'West Oakland', coordinate: coordinates[2] },
      ],
      entrances: [{ id: 'EMBR_1', parent: 'EMBR', coordinate: [-122.398, 37.793] }],
      segments: [segment],
      trains: [{ id: 'ride', color: '#ffee22', legs: [{ ...segment, departure: 10, arrival: 160, dwellEnd: 170 }] }],
      timestamp: 1800000000,
    }),
    fetchPage: async url => {
      const features = url.hostname === 'tigerweb.geo.census.gov' ? [{
        type: 'Feature', properties: { GEOID: '06001' }, geometry: { type: 'Polygon', coordinates: [[
          [-122.32, 37.79], [-122.27, 37.79], [-122.27, 37.82], [-122.32, 37.82], [-122.32, 37.79],
        ]] },
      }] : [];
      return Response.json({ type: 'FeatureCollection', features });
    },
  });
  assert.match(text, /name rail-embr-woak\n/);
  assert.match(text, /name ent-embr_1\n/);
  const compiled = compileScene({ path: name, text });
  assert.equal(compiled.diagnostics, undefined, JSON.stringify(compiled.diagnostics));
  function train(seconds) {
    const frame = evaluateFrame(compiled.value, seconds * 30);
    assert.equal(frame.diagnostics, undefined, JSON.stringify(frame.diagnostics));
    return frame.value.objects.find(({ path }) => path === '/obj/tr-1-1').parameters;
  }
  const start = train(10), bend = train(47), end = train(160);
  assert.ok(train(0).ty < -100);
  assert.ok(start.tx < bend.tx && bend.tx < end.tx);
  assert.ok(bend.tz < start.tz && bend.tz < end.tz);
  assert.notEqual(start.ry, end.ry);
  assert.equal(train(165).tx, end.tx);
  assert.ok(train(171).ty < -100);
});
