import assert from 'node:assert/strict';
import test from 'node:test';
import { compileScene } from '@constructive-3d/core';
import { analyzeInundation, classifyAssetRisk, FLOOD_SCENARIOS, resolveFloodScenario, SF_MHHW_ABOVE_MSL_M } from '../src/flood/scenarios.mjs';
import { analyzeParcelFloodImpact, buildParcelOutlines } from '../src/flood/parcels.mjs';
import { buildShipyardLandmarks } from '../src/flood/shipyard.mjs';
import { buildCriticalInfrastructure, buildFloodSurface, buildSeawallAlignment } from '../src/flood/surface.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { loadDataSf, sourceRequest } from '../src/sources.mjs';
import { placeTerrainLayers } from '../src/terrain-preview.mjs';
import { tileBuilders } from '../src/tile-scenes.mjs';
import { terrariumTile } from './fixtures/terrarium.mjs';

function streamScene(name, text) {
  const compiled = compileScene({ path: `${name}.c3d`, text }, { contexts: tileBuilders.contexts() });
  assert.equal(compiled.diagnostics, undefined);
  return compiled.value;
}

test('flood scenarios resolve presets, custom overrides, and reject invalid inputs', () => {
  const slr108 = resolveFloodScenario('slr-66-storm');
  assert.equal(slr108.id, 'slr-66-storm');
  assert.equal(slr108.waterLevelM, 2.74);
  assert.equal(slr108.baseDatumOffsetM, SF_MHHW_ABOVE_MSL_M);
  assert.equal(slr108.waterElevationMslM, Number((2.74 + SF_MHHW_ABOVE_MSL_M).toFixed(2)));

  const custom = resolveFloodScenario({ scenario: 'storm-100yr', waterLevelM: 4.5, baseDatumOffsetM: 0 });
  assert.equal(custom.waterLevelM, 4.5);
  assert.equal(custom.waterElevationMslM, 4.5);
  assert.equal(custom.id, 'storm-100yr');

  const nestedCustom = resolveFloodScenario({ scenario: custom });
  assert.equal(nestedCustom.waterLevelM, 4.5);
  assert.equal(nestedCustom.waterElevationMslM, 4.5);

  assert.equal(Object.keys(FLOOD_SCENARIOS).length, 5);
  assert.throws(() => resolveFloodScenario('unknown-preset'), /Unknown flood scenario/);
  assert.throws(() => resolveFloodScenario({ waterLevelM: 99 }), /Invalid flood waterLevelM/);
});

test('inundation analysis quantifies flooded area, depths, and seawall mitigation for critical assets', () => {
  const grid = {
    columns: 3,
    rows: 3,
    origin: [-100, -100],
    spacing: [100, 100],
    // Absolute MSL elevations (with datumM = 2):
    // west col = 6 m (dry), center col = 2.5 m (inundated at 3.69 m MSL), east col = 0.5 m (submerged at 3.69 m MSL)
    heights: [
      4, 0.5, -1.5,
      4, 0.5, -1.5,
      4, 0.5, -1.5,
    ],
  };
  const assets = [
    { id: 'hill-station', name: 'Hill Station', kind: 'pump-station', position: [-100, 0] },
    { id: 'treatment-plant', name: 'Treatment Plant', kind: 'clarifier', position: [0, 0] },
    { id: 'shoreline-pump', name: 'Shoreline Pump', kind: 'pump-station', position: [100, 0] },
  ];

  const unmitigated = analyzeInundation(grid, { scenario: 'slr-66-storm', datumM: 2, assets });
  assert.equal(unmitigated.seawallProtected, false);
  assert.equal(unmitigated.waterElevationMslM, 3.69);
  assert.equal(unmitigated.floodedCells, 6);
  assert.equal(unmitigated.maxDepthM, 3.19);
  assert.deepEqual(
    unmitigated.assets.map(({ id, status }) => [id, status]),
    [['hill-station', 'dry'], ['treatment-plant', 'inundated'], ['shoreline-pump', 'submerged']],
  );

  const protectedRun = analyzeInundation(grid, {
    scenario: 'slr-66-storm',
    datumM: 2,
    seawall: { built: true, crestElevationM: 4.5, interiorLevelM: 0 },
    assets,
  });
  assert.equal(protectedRun.seawallProtected, true);
  assert.equal(protectedRun.floodedCells, 0);
  assert.ok(protectedRun.assets.every(({ status }) => status === 'dry'));

  // Flood surface preserves distinct surge elevation in flat/offline builds (below 0.85 m markers) AND converts datum on live terrain
  const frame = { origin: [-122.391, 37.7415], bounds: [-100, -100, 100, 100] };
  const [surface] = buildFloodSurface(frame, { scenario: 'slr-66-storm' });
  const [storm42] = buildFloodSurface(frame, { scenario: 'storm-100yr' });
  assert.equal(surface.absoluteElevationM, 3.69);
  assert.ok(surface.geometry.positions[1] > storm42.geometry.positions[1]);
  assert.ok(surface.geometry.positions[1] < 0.85);
  const placed = placeTerrainLayers({ grid, datumM: 2, tiles: 1, bytes: 0 }, [{ meshes: [surface] }], []);
  assert.equal(Number(placed.layers[0].meshes[0].geometry.positions[1].toFixed(2)), 1.69);

  // Built seawall subdivides long spans so terrainVertexGrade hugs intervening low terrain with no gaps
  const valleyGrid = {
    columns: 5,
    rows: 3,
    origin: [-100, -100],
    spacing: [50, 100],
    // Valley dip (-4 m) at x = 0 between x = -100 (0 m) and x = +100 (0 m)
    heights: [
      0, -2, -4, -2, 0,
      0, -2, -4, -2, 0,
      0, -2, -4, -2, 0,
    ],
  };
  const seawallMeshes = buildSeawallAlignment(frame, {
    mode: 'built',
    heightM: 4,
    segmentLengthM: 20,
    alignment: [[-122.3921, 37.7415], [-122.3899, 37.7415]],
  });
  const placedSeawall = placeTerrainLayers({ grid: valleyGrid, datumM: 0, tiles: 1, bytes: 0 }, [{ meshes: seawallMeshes }], []);
  const barrierPositions = placedSeawall.layers[0].meshes[0].geometry.positions;
  const ys = [];
  for (let i = 1; i < barrierPositions.length; i += 3) ys.push(barrierPositions[i]);
  assert.ok(Math.min(...ys) <= -5.5, `expected seawall base to drop into valley dip, got min y=${Math.min(...ys)}`);

  // Depth-banded flood surface splits water into scientific depth bands and omits dry terrain
  const [banded] = buildFloodSurface(frame, { scenario: 'slr-66-storm', depthBands: true, gridStepM: 50 });
  const bandedPlaced = placeTerrainLayers({ grid, datumM: 2, tiles: 1, bytes: 0 }, [{ meshes: [banded] }], []);
  const bandNames = bandedPlaced.layers[0].meshes.map(m => m.name);
  assert.ok(bandNames.includes('flood-surface-slr-66-storm-deep-surge'), `expected deep-surge band, got ${bandNames}`);
  assert.ok(bandNames.includes('flood-surface-slr-66-storm-shallow-overlap'), `expected shallow-overlap band, got ${bandNames}`);
  const totalFloodQuads = bandedPlaced.layers[0].meshes.reduce((n, m) => n + m.geometry.indices.length / 6, 0);
  assert.ok(totalFloodQuads < 16, `expected dry west cells to be omitted, got ${totalFloodQuads} quads`);

  // Polygon-clipped depth bands never emit vertices outside the bayward seawall boundary
  const [clippedBanded] = buildFloodSurface(frame, {
    scenario: 'slr-66-storm',
    depthBands: true,
    gridStepM: 25,
    polygon: [[-122.391, 37.742], [-122.390, 37.742], [-122.390, 37.741], [-122.391, 37.741]],
  });
  const clippedPlaced = placeTerrainLayers({ grid, datumM: 2, tiles: 1, bytes: 0 }, [{ meshes: [clippedBanded] }], []);
  for (const m of clippedPlaced.layers[0].meshes) {
    for (let i = 0; i < m.geometry.positions.length; i += 3) {
      assert.ok(m.geometry.positions[i] >= -0.01, `expected no vertex west of x=0 seawall, got x=${m.geometry.positions[i]}`);
    }
  }

  // Dynamic infrastructure risk adapts to each scene's flood elevation on terrain (hiding rings for dry facilities)
  const infraMeshes = buildCriticalInfrastructure(frame, {
    scenario: 'auto',
    showRiskRings: true,
    facilities: [
      { id: 'dry-hill', kind: 'pump-station', coordinates: [-122.3921, 37.7415], risk: 'submerged' },
      { id: 'wet-shore', kind: 'pump-station', coordinates: [-122.3899, 37.7415], risk: 'dry' },
    ],
  });
  const placedInfra = placeTerrainLayers(
    { grid, datumM: 2, tiles: 1, bytes: 0 },
    [{ meshes: [storm42] }, { meshes: infraMeshes }],
    [],
  );
  const placedInfraNames = placedInfra.layers[1].meshes.map(m => m.name);
  assert.ok(!placedInfraNames.includes('infra-dry-hill-risk-ring'), 'dry facility should omit risk ring');
  assert.ok(placedInfraNames.includes('infra-wet-shore-risk-ring'), 'flooded facility should show risk ring');
  assert.equal(placedInfra.layers[1].meshes.find(m => m.name === 'infra-dry-hill-status').color, '#3b9c6e');
  assert.equal(placedInfra.layers[1].meshes.find(m => m.name === 'infra-wet-shore-status').color, '#e67e22');

  assert.equal(classifyAssetRisk(2.0), 'submerged');
  assert.equal(classifyAssetRisk(0.4), 'inundated');
  assert.equal(classifyAssetRisk(-0.2, 0.5), 'threatened');
  assert.equal(classifyAssetRisk(-1.0, 0.5), 'dry');

  // Reusable parcel outlines and live DEM per-parcel flood impact
  const sampleParcels = [
    {
      id: 'hill-parcel',
      label: 'Hill Parcel',
      color: '#facc15',
      polygon: [[-122.3924, 37.7405], [-122.3915, 37.7405], [-122.3915, 37.7425], [-122.3924, 37.7425]],
    },
    {
      id: 'shore-parcel',
      label: 'Shore Parcel',
      color: '#f97316',
      polygon: [[-122.3904, 37.7405], [-122.3896, 37.7405], [-122.3896, 37.7425], [-122.3904, 37.7425]],
    },
  ];
  const parcelMeshes = buildParcelOutlines(frame, { parcels: sampleParcels, prefix: 'test-parcel' });
  assert.equal(parcelMeshes.length, 2);
  assert.equal(parcelMeshes[0].name, 'test-parcel-hill-parcel-outline');
  assert.equal(parcelMeshes[0].terrainVertexGrade, true);
  const parcelImpact = analyzeParcelFloodImpact(grid, frame, sampleParcels, { scenario: 'slr-66-storm', datumM: 2 });
  assert.equal(parcelImpact.parcels[0].floodedPct, 0);
  assert.equal(parcelImpact.parcels[0].status, 'dry');
  assert.ok(parcelImpact.parcels[1].floodedPct > 50);
  assert.notEqual(parcelImpact.parcels[1].status, 'dry');

  // Procedural shipyard landmarks (gantry crane, drydock, cranes, Navy building, ship, tugboat)
  const shipyardMeshes = buildShipyardLandmarks(frame, {
    prefix: 'test-shipyard',
    items: [
      { id: 'crane', kind: 'gantry-crane', coordinates: [-122.391, 37.7415] },
      { id: 'dock', kind: 'drydock', coordinates: [-122.3905, 37.7415], craneTrack: { gaugeM: 12.2 }, capstans: 4 },
      { id: 'jib', kind: 'pier-crane', coordinates: [-122.3902, 37.7416] },
      { id: 'portal', kind: 'portal-crane', coordinates: [-122.3903, 37.7413], slewDeg: 90 },
      { id: 'shop', kind: 'navy-building', roof: 'sawtooth', heightM: 12, material: 'hps-corrugated-metal-rust-streaks',
        glazingMaterial: 'hps-steel-sash-windows', bands: [{ fromM: 4, toM: 7, material: 'hps-steel-sash-windows' }],
        footprint: [[-122.3912, 37.7410], [-122.3908, 37.7410], [-122.3908, 37.7412], [-122.3912, 37.7412]] },
      { id: 'pumphouse', kind: 'navy-building', roof: 'gable', heightM: 6, ridgeM: 9, material: 'brick-facade',
        towers: [{ sizeM: [4, 4], heightM: 20 }],
        footprint: [[-122.3914, 37.7416], [-122.3913, 37.7416], [-122.3913, 37.74165], [-122.3914, 37.74165]] },
      { id: 'tiered', kind: 'navy-building', heightM: 5.6, material: 'hps-painted-concrete-peeling',
        footprint: [[-122.36719, 37.728604], [-122.367074, 37.728724], [-122.366663, 37.728488], [-122.366787, 37.728359]],
        plan: { upperFraction: 0.5, firstFloorM: 3, secondFloorM: 2.6, ridgeM: 6.1,
          windows: [{ side: 'south', level: 1, at: [0.1, 0.3] }], doors: [{ side: 'east', at: [0.5] }, { side: 'upper-east', level: 1, at: 0.3 }],
          landings: [{ side: 'west', level: 1, at: 0.5, stair: true }] } },
      { id: 'vessel', kind: 'ship', coordinates: [-122.3900, 37.7415], waterlineM: 2.6 },
      { id: 'tug', kind: 'tugboat', coordinates: [-122.3898, 37.7414] },
    ],
  });
  const shipyardNames = shipyardMeshes.map(m => m.name);
  assert.ok(shipyardNames.includes('test-shipyard-crane-truss'));
  assert.ok(shipyardNames.includes('test-shipyard-dock-walls'));
  assert.ok(shipyardNames.includes('test-shipyard-jib-steel'));
  assert.ok(shipyardNames.includes('test-shipyard-vessel-hull'));
  assert.ok(shipyardNames.includes('test-shipyard-tug-cabin'));
  const truss = shipyardMeshes.find(m => m.name === 'test-shipyard-crane-truss');
  const hull = shipyardMeshes.find(m => m.name === 'test-shipyard-vessel-hull');
  assert.ok(Array.isArray(truss.terrainSolidAnchor));
  // Regunning crane: 222 m runway girders, LiDAR-height test frame near 115 m.
  const heightsOf = mesh => mesh.geometry.positions.filter((_, i) => i % 3 === 1);
  const frameTop = Math.max(...heightsOf(shipyardMeshes.find(m => m.name === 'test-shipyard-crane-test-frame')));
  assert.ok(frameTop > 110 && frameTop < 120, `test frame top ${frameTop}`);
  assert.ok(shipyardNames.includes('test-shipyard-dock-crane-track'));
  assert.ok(shipyardNames.includes('test-shipyard-portal-steel'));
  const shopWalls = shipyardMeshes.find(m => m.name === 'test-shipyard-shop-walls');
  assert.equal(shopWalls.material, 'hps-corrugated-metal-rust-streaks');
  assert.ok(Math.min(...heightsOf(shopWalls)) < 0, 'walls run below grade as a plinth');
  assert.equal(shipyardMeshes.find(m => m.name === 'test-shipyard-shop-band-1').material, 'hps-steel-sash-windows');
  assert.ok(shipyardNames.includes('test-shipyard-shop-roof-glazing'));
  const ridge = Math.max(...heightsOf(shipyardMeshes.find(m => m.name === 'test-shipyard-pumphouse-roof')));
  assert.ok(Math.abs(ridge - 9) < 1e-6);
  assert.ok(shipyardNames.includes('test-shipyard-pumphouse-tower-1'));
  // Tiered building: full first floor, second-floor volume over the west part, flat roof east, facade parts.
  for (const part of ['walls', 'roof-flat', 'roof', 'windows', 'doors', 'landings', 'stair']) {
    assert.ok(shipyardNames.includes(`test-shipyard-tiered-${part}`), `tiered ${part}`);
  }
  const tieredWalls = Math.max(...heightsOf(shipyardMeshes.find(m => m.name === 'test-shipyard-tiered-walls')));
  const tieredFlat = Math.max(...heightsOf(shipyardMeshes.find(m => m.name === 'test-shipyard-tiered-roof-flat')));
  assert.ok(Math.abs(tieredWalls - 5.6) < 1e-6 && Math.abs(tieredFlat - 3) < 1e-6);
  assert.throws(() => buildShipyardLandmarks(frame, { items: [{ id: 'x', kind: 'navy-building', coordinates: [-122.391, 37.7415] }] }),
    /needs a footprint/);
  assert.equal(hull.absoluteElevationM, 2.6);
  assert.equal(hull.terrainSolidAnchor, undefined);
});

test('DataSF flood and sea-level rise sources format live Socrata GeoJSON queries', async () => {
  const bbox = [-122.405, 37.720, -122.364, 37.752];
  const expected = [
    ['flood-risk-100yr', 'jzu3-4yxp'],
    ['slr-24-storm-100yr', 'esku-ejgv'],
    ['slr-66-storm-100yr', '6ann-usi8'],
    ['slr-108-vulnerability-line', '92e4-7ptg'],
    ['fema-flood-hazards', 'jyce-e25k'],
  ];
  for (const [key, dataset] of expected) {
    const req = sourceRequest(key, { tiles: true });
    assert.equal(new URL(req.requestUrl).pathname, `/resource/${dataset}.geojson`);
  }

  const polygon = {
    type: 'Polygon',
    coordinates: [[[-122.392, 37.741], [-122.390, 37.741], [-122.390, 37.743], [-122.392, 37.743], [-122.392, 37.741]]],
  };
  const features = await loadDataSf('slr-66-storm-100yr', bbox, {
    fetchPage: async url => {
      assert.equal(url.pathname, '/resource/6ann-usi8.geojson');
      return Response.json({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: polygon, properties: { source_id: 'row-1', slr108: 'Y' } }],
      });
    },
  });
  assert.equal(features.length, 1);
  assert.equal(features[0].id, 'row-1');
});

test('Bayview Hunters Point flood simulation scenes compile with live DataSF flood layers and terrain surge plane', async () => {
  const entries = await sceneEntries();
  const fetchTile = async () => new Response(terrariumTile(() => 2));

  const FLOOD_108_DATASETS = ['/resource/6ann-usi8.geojson', '/resource/92e4-7ptg.geojson'];

  for (const [name, expectedObjects, expectBuildings, extraDatasets = []] of [
    ['bayview-hunters-point', ['bayview-surge-unmitigated-deep-surge', 'bayview-seawall-unbuilt-alignment', 'shipyard-parcel-parcel-b-outline', 'shipyard-parcel-parcel-g-outline', 'infra-sep-sedimentation-north-rim', 'shipyard-building-101-walls', 'shipyard-building-115-walls'], true, FLOOD_108_DATASETS],
    ['bayview-hunters-point-baseline', ['bayview-surge-baseline', 'bayview-seawall-unbuilt-alignment', 'shipyard-parcel-parcel-b-outline'], true],
    ['bayview-hunters-point-terrain-108', ['bayview-surge-unmitigated-deep-surge', 'bayview-seawall-unbuilt-alignment', 'shipyard-parcel-parcel-b-outline', 'shipyard-parcel-parcel-g-outline'], false, FLOOD_108_DATASETS],
    ['bayview-hunters-point-storm-42', ['bayview-surge-42-shallow-overlap', 'bayview-seawall-unbuilt-alignment'], true],
    ['bayview-hunters-point-slr-66', ['bayview-surge-66-moderate-overlap', 'bayview-seawall-unbuilt-alignment'], true],
    ['bayview-hunters-point-extreme-144', ['bayview-surge-144-deep-surge', 'bayview-seawall-unbuilt-alignment'], true],
    ['bayview-hunters-point-treatment-plant', ['bayview-surge-unmitigated-deep-surge', 'infra-sep-digester-east-1-digester', 'infra-corridor-islais-sewer-trunk'], true, FLOOD_108_DATASETS],
    ['bayview-hunters-point-seawall', ['bayview-surge-bayward-deep-surge', 'bayview-seawall-barrier', 'bayview-seawall-crest', 'infra-sep-sedimentation-north-rim'], true],
    ['bayview-hunters-point-seawall-corridor', ['bayview-surge-bayward-deep-surge', 'bayview-seawall-barrier', 'bayview-seawall-crest'], true],
    ['bayview-hunters-point-shipyard', ['bayview-surge-unmitigated-deep-surge', 'shipyard-parcel-parcel-a-outline', 'shipyard-parcel-parcel-b-outline', 'shipyard-parcel-parcel-g-outline', 'shipyard-building-101-walls', 'shipyard-parcel-b-125-candidate-walls', 'shipyard-building-115-walls', 'shipyard-regunning-crane-truss', 'shipyard-drydock-4-walls', 'shipyard-ship-drydock-4-hull'], true, FLOOD_108_DATASETS],
    ['bayview-hunters-point-shipyard-baseline', ['bayview-surge-baseline', 'shipyard-parcel-parcel-b-outline', 'shipyard-regunning-crane-truss', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-terrain', ['bayview-surge-unmitigated-deep-surge', 'shipyard-parcel-parcel-b-outline', 'shipyard-parcel-parcel-g-outline'], false, FLOOD_108_DATASETS],
    ['bayview-hunters-point-shipyard-seawall', ['bayview-surge-bayward-deep-surge', 'bayview-seawall-barrier', 'shipyard-parcel-parcel-b-outline', 'shipyard-regunning-crane-truss'], true],
    ['bayview-hunters-point-shipyard-42', ['bayview-surge-42-shallow-overlap', 'shipyard-parcel-parcel-b-outline', 'shipyard-regunning-crane-truss'], true],
    ['bayview-hunters-point-shipyard-66', ['bayview-surge-66-moderate-overlap', 'shipyard-parcel-parcel-b-outline', 'shipyard-regunning-crane-truss'], true],
    ['bayview-hunters-point-shipyard-144', ['bayview-surge-144-deep-surge', 'shipyard-parcel-parcel-b-outline', 'shipyard-regunning-crane-truss'], true],
    ['bayview-hunters-point-shipyard-waterfront', ['bayview-surge-unmitigated-deep-surge', 'shipyard-regunning-crane-truss', 'shipyard-drydock-4-walls', 'shipyard-portal-crane-dd4-n1-steel', 'shipyard-ship-drydock-4-hull', 'shipyard-tugboat-south-cabin'], true, FLOOD_108_DATASETS],
    ['bayview-hunters-point-shipyard-waterfront-baseline', ['bayview-surge-baseline', 'shipyard-regunning-crane-truss', 'shipyard-drydock-4-walls', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-waterfront-42', ['bayview-surge-42-shallow-overlap', 'shipyard-regunning-crane-truss', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-waterfront-66', ['bayview-surge-66-moderate-overlap', 'shipyard-regunning-crane-truss', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-waterfront-144', ['bayview-surge-144-deep-surge', 'shipyard-regunning-crane-truss', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-waterfront-seawall', ['bayview-surge-bayward-deep-surge', 'bayview-seawall-barrier', 'shipyard-regunning-crane-truss', 'shipyard-ship-drydock-4-hull'], true],
    ['bayview-hunters-point-shipyard-parcel-b', ['bayview-surge-unmitigated-deep-surge', 'shipyard-parcel-parcel-b-outline', 'shipyard-portal-crane-dd3-steel', 'shipyard-ship-north-pier-hull'], true, FLOOD_108_DATASETS],
    ['bayview-hunters-point-shipyard-parcel-b-baseline', ['bayview-surge-baseline', 'shipyard-parcel-parcel-b-outline', 'shipyard-portal-crane-dd3-steel', 'shipyard-ship-north-pier-hull'], true],
    ['bayview-hunters-point-shipyard-parcel-b-42', ['bayview-surge-42-shallow-overlap', 'shipyard-parcel-parcel-b-outline', 'shipyard-portal-crane-dd3-steel'], true],
    ['bayview-hunters-point-shipyard-parcel-b-66', ['bayview-surge-66-moderate-overlap', 'shipyard-parcel-parcel-b-outline', 'shipyard-portal-crane-dd3-steel'], true],
  ]) {
    const text = await buildScene(name, entries.get(name), { fetchTile });
    assert.doesNotMatch(text, /@wavegrid\/|City of [S]an Francisco/i);
    const frame = checkScene(name, text);
    for (const object of expectedObjects) {
      assert.ok(frame.objects.some(({ path }) => path === `/obj/${object}`), `${name}: missing /obj/${object}`);
    }
    const bindings = tileBuilders.bindings(streamScene(name, text));
    const datasets = bindings.map(({ config }) => new URL(config.url).pathname).sort();
    assert.deepEqual(datasets, [
      '/resource/3psu-pn9h.geojson',
      '/resource/gtr9-ntp6.geojson',
      ...extraDatasets,
      ...(expectBuildings ? ['/resource/ynuv-fyni.geojson'] : []),
    ].sort());
  }
});
