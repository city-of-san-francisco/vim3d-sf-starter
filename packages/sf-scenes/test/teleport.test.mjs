import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { file } from '../src/files.mjs';
import {
  createDataSfAddressProvider,
  headingToYaw,
  inCityDriveBounds,
  looksLikeAddressQuery,
  parseAddressQuery,
  projectDestination,
  searchTeleportProviders,
  SF_NEIGHBORHOODS,
} from '../src/teleport.mjs';

test('all curated SF neighborhoods project inside city-drive bounds with unique IDs', () => {
  assert.ok(SF_NEIGHBORHOODS.length >= 30);
  const ids = new Set();
  for (const neighborhood of SF_NEIGHBORHOODS) {
    assert.ok(!ids.has(neighborhood.id), `Duplicate id: ${neighborhood.id}`);
    ids.add(neighborhood.id);
    assert.ok(neighborhood.label.length > 0);
    assert.ok(neighborhood.scene, `Missing projected scene coords for ${neighborhood.label}`);
    assert.ok(inCityDriveBounds(neighborhood.scene.x, neighborhood.scene.z), `${neighborhood.label} out of bounds`);
    assert.ok(Number.isFinite(neighborhood.scene.yaw));
  }
});

test('headingToYaw aligns compass bearings to East=+X, North=-Z scene coordinates', () => {
  const step = headingDeg => {
    const yaw = headingToYaw(headingDeg);
    return [Math.sin(yaw), Math.cos(yaw)];
  };
  const near = ([ax, az], [bx, bz]) => {
    assert.ok(Math.abs(ax - bx) < 1e-12 && Math.abs(az - bz) < 1e-12, `${[ax, az]} !== ${[bx, bz]}`);
  };
  near(step(0), [0, -1]);
  near(step(90), [1, 0]);
  near(step(180), [0, 1]);
  near(step(270), [-1, 0]);
});

test('projectDestination rejects coordinates outside SF city-drive bounds', () => {
  assert.equal(projectDestination({ lon: -74.006, lat: 40.7128 }), null);
  assert.equal(projectDestination({ lon: NaN, lat: 37.77 }), null);
  const civic = projectDestination({ lon: -122.41657, lat: 37.777328, headingDeg: 90 });
  assert.ok(civic && inCityDriveBounds(civic.x, civic.z));
});

test('DataSF address provider queries bounded EAS rows, deduplicates, and isolates errors', async () => {
  assert.equal(looksLikeAddressQuery('Mission'), false);
  assert.equal(looksLikeAddressQuery('55'), false);
  assert.equal(looksLikeAddressQuery('555 California'), true);

  let requestedUrl;
  const provider = createDataSfAddressProvider({
    async fetchImpl(url) {
      requestedUrl = String(url);
      return {
        ok: true,
        async json() {
          return [
            { address: '555 CALIFORNIA ST', latitude: '37.79258', longitude: '-122.40352' },
            { address: '555 CALIFORNIA ST', latitude: '37.79258', longitude: '-122.40352' },
            { address: '999 OUTSIDE SF', latitude: '40.7128', longitude: '-74.0060' },
          ];
        },
      };
    },
  });

  const failingProvider = {
    id: 'failing',
    minQueryLength: 2,
    async search() {
      throw new Error('offline');
    },
  };

  assert.deepEqual(parseAddressQuery('1 S Van Ness'), { houseNumber: '1', prefix: '1 SOUTH VAN NESS' });
  assert.deepEqual(parseAddressQuery('1 03rd St'), { houseNumber: '1', prefix: '1 03RD ST' });
  assert.deepEqual(parseAddressQuery('1 Buena Vista Ave East'), { houseNumber: '1', prefix: '1 BUENA VISTA AVE EAST' });
  assert.deepEqual(parseAddressQuery('1 A Broderick St'), { houseNumber: '1', prefix: '1 A BRODERICK ST' });
  assert.deepEqual(parseAddressQuery('555 California,'), { houseNumber: '555', prefix: '555 CALIFORNIA' });

  const results = await searchTeleportProviders([provider, failingProvider], '555 California,', new AbortController().signal);
  assert.match(requestedUrl, /3mea-di5p\.json/);
  assert.match(requestedUrl, /%24q=555(\+|%20)CALIFORNIA/);
  assert.match(requestedUrl, /address_number%3D%27555%27/);
  assert.match(requestedUrl, /starts_with%28upper%28address%29/);
  assert.equal(results.length, 1);
  assert.equal(results[0].label, '555 CALIFORNIA ST');
  assert.equal(results[0].group, 'addresses');
  assert.ok(inCityDriveBounds(results[0].scene.x, results[0].scene.z));
});

test('game mode client with Blocks command palette bundles cleanly with esbuild', async () => {
  const result = await build({
    entryPoints: [fileURLToPath(file('src/game.mjs'))],
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    write: false,
  });
  assert.equal(result.errors.length, 0);
  assert.equal(result.outputFiles.length, 1);
  assert.ok(result.outputFiles[0].contents.byteLength > 1000);
});
