import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@constructive-3d/core';
import { buildScene, sceneEntries } from '../src/scene.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import {
  classifyBuildingInundation,
  classifyElevationTier,
  EMBARCADERO_STAGES,
} from '../src/flood/inundation.mjs';
import { embarcaderoOrigin } from '../src/flood/embarcadero-sim.mjs';

const name = 'embarcadero-flood-sim';
const contexts = tileBuilders.contexts();

function value(result) {
  assert.equal(result.diagnostics, undefined, JSON.stringify(result.diagnostics));
  return result.value;
}

async function compile(options) {
  const text = await buildScene(name, (await sceneEntries()).get(name), options);
  return value(compileScene({ path: `${name}.c3d`, text }, { contexts }));
}

test('classifyElevationTier and classifyBuildingInundation bucket footprints by MSL terrain elevation', () => {
  assert.equal(classifyElevationTier(1.2), 'submerged');
  assert.equal(classifyElevationTier(3.1), 'inundated');
  assert.equal(classifyElevationTier(4.2), 'threatened');
  assert.equal(classifyElevationTier(6.5), 'dry');

  const grid = {
    columns: 2,
    rows: 2,
    origin: [-100, -100],
    spacing: [200, 200],
    heights: [1.5, 3.2, 4.1, 6.0],
  };
  const polygonAt = (lon, lat) => ({
    type: 'Feature',
    properties: { hgt_median_m: 15 },
    geometry: {
      type: 'Polygon',
      coordinates: [[[lon - 0.00005, lat - 0.00005], [lon + 0.00005, lat - 0.00005], [lon + 0.00005, lat + 0.00005], [lon - 0.00005, lat + 0.00005], [lon - 0.00005, lat - 0.00005]]],
    },
  });
  const [oLon, oLat] = embarcaderoOrigin;
  const dataset = {
    id: 'building-footprints',
    features: [
      polygonAt(oLon - 0.0008, oLat + 0.0007),
      polygonAt(oLon + 0.0008, oLat + 0.0007),
      polygonAt(oLon - 0.0008, oLat - 0.0007),
      polygonAt(oLon + 0.0008, oLat - 0.0007),
    ],
  };
  const { groups, summary } = classifyBuildingInundation(dataset, {
    origin: embarcaderoOrigin,
    grid,
    datumM: 0,
    stages: EMBARCADERO_STAGES,
  });
  assert.equal(summary.total, 4);
  assert.equal(groups.submerged.length, 1);
  assert.equal(groups.inundated.length, 1);
  assert.equal(groups.threatened.length, 1);
  assert.equal(groups.dry.length, 1);

  // An edge-straddling footprint whose centroid falls outside the grid still classifies using its in-bounds corner.
  const edgeCrossing = {
    type: 'Feature',
    properties: { hgt_median_m: 14 },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [oLon - 0.0020, oLat + 0.0014],
        [oLon - 0.0005, oLat + 0.0014],
        [oLon - 0.0005, oLat + 0.0005],
        [oLon - 0.0020, oLat + 0.0005],
        [oLon - 0.0020, oLat + 0.0014],
      ]],
    },
  };
  const edgeResult = classifyBuildingInundation([edgeCrossing], {
    origin: embarcaderoOrigin,
    grid,
    datumM: 0,
    stages: EMBARCADERO_STAGES,
  });
  assert.equal(edgeResult.groups.submerged.length, 1);
  assert.equal(edgeResult.groups.dry.length, 0);
});

test('Embarcadero flood sim drives surge, lag, spring buoy, depth color ramps, seawall, gauges, and chase camera', async () => {
  const compiled = await compile({ offline: true });
  assert.deepEqual(tileBuilders.bindings(compiled), []);
  const scene = value(fromStorageGraph(JSON.parse(JSON.stringify(toStorageGraph(compiled))), { contexts }));

  const f0 = value(evaluateFrame(scene, 0));
  const f100 = value(evaluateFrame(scene, 100));
  const f200 = value(evaluateFrame(scene, 200));
  const f300 = value(evaluateFrame(scene, 300));

  const obj = (snap, id) => snap.objects.find(({ path }) => path === `/obj/${id}`);

  // Primary surge elevation hits authored scenario milestones at frames 0, 100, 200, and 300.
  assert.ok(Math.abs(f0.channels['/ch/surge/value'] - 0.95) < 1e-6);
  assert.ok(Math.abs(f100.channels['/ch/surge/value'] - 2.60) < 0.01);
  assert.ok(Math.abs(f200.channels['/ch/surge/value'] - 3.70) < 0.01);
  assert.ok(Math.abs(f300.channels['/ch/surge/value'] - 4.60) < 1e-6);

  // Lagged seepage trails the rising surge during ascent, and spring buoy follows live water-msl.
  assert.ok(f200.channels['/ch/surge-lag/value'] < f200.channels['/ch/surge/value']);
  assert.ok(f300.channels['/ch/buoy-heave/value'] > f0.channels['/ch/buoy-heave/value'] + 3.0);

  // Water surface top follows water-msl on the bay side while lagged inland seepage trails on the city side.
  const water0 = obj(f0, 'water-surge');
  const water200 = obj(f200, 'water-surge');
  const water300 = obj(f300, 'water-surge');
  const seepage200 = obj(f200, 'water-seepage');
  assert.ok(Math.abs((water0.parameters.ty + 0.5) - f0.channels['/ch/water-msl/value']) < 1e-6);
  assert.ok(water300.parameters.ty > water0.parameters.ty + 3.0);
  assert.ok(water300.material.diffuse[3] < water0.material.diffuse[3]);
  assert.ok(water200.parameters.tx > seepage200.parameters.tx);
  assert.ok(seepage200.parameters.ty < water200.parameters.ty);

  // Seawall shifts from safe green at frame 0 to breach crimson at frame 300.
  const seawall0 = obj(f0, 'seawall-north');
  const seawall300 = obj(f300, 'seawall-north');
  assert.ok(seawall0.material.diffuse[1] > seawall0.material.diffuse[0]);
  assert.ok(seawall300.material.diffuse[0] > seawall300.material.diffuse[1]);

  // Tide-gauge warning lights stay dark at baseline, trigger in staged crest order (pier1/ferry by f=100, pier14 by f=200), and peak at f=300.
  assert.ok(obj(f100, 'pier1-warning').light.intensity > 0);
  assert.ok(obj(f100, 'ferry-warning').light.intensity > 0);
  assert.equal(obj(f100, 'pier14-warning').light.intensity, 0);
  assert.ok(obj(f200, 'pier14-warning').light.intensity > 0);
  for (const station of ['pier1', 'ferry', 'pier14']) {
    assert.equal(obj(f0, `${station}-warning`).light.intensity, 0);
    assert.equal(obj(f300, `${station}-warning`).light.intensity, 1800);
    const marker300 = obj(f300, `${station}-waterline`);
    assert.ok(Math.abs(marker300.worldMatrix[13] - (water300.parameters.ty + 0.5)) < 1e-6);
  }

  // Animated seawall-chase camera sweeps along Embarcadero and tracks rising ferry-waterline.
  const cam0 = obj(f0, 'seawall-chase').camera;
  const cam300 = obj(f300, 'seawall-chase').camera;
  assert.ok(cam300.position[0] < cam0.position[0] - 80);
  assert.ok(cam300.position[2] > cam0.position[2] + 180);
  assert.ok(cam300.position[1] > cam0.position[1] + 3.0);
});

test('Embarcadero flood sim supports --style ps2 without altering surge channels', async () => {
  const standard = value(evaluateFrame(await compile({ offline: true }), 200));
  const ps2 = value(evaluateFrame(await compile({ offline: true, style: 'ps2' }), 200));
  assert.equal(standard.displayTransform, 'agx');
  assert.equal(ps2.displayTransform, 'standard');
  assert.deepEqual(ps2.channels, standard.channels);
});
