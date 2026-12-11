import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Raycaster, Vector3 } from 'three';
import { signedMeshVolume } from '../src/characters/index.mjs';
import { executeDistrict } from '../src/map-graph.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { placeTerrainLayers } from '../src/terrain-preview.mjs';
import { CAR_TYPES, carDriverEye, carLabel } from '../src/vehicles/car-asset.mjs';
import { createCarVisual } from '../src/vehicles/car-visual.mjs';
import {
  ARCHETYPES,
  BODY_STYLES,
  CarAsset,
  LIVERY_STYLES,
  PALETTES,
  ROOF_STYLES,
  SELF_DRIVING_CARS,
  SHOWCASE_LINEUP,
  SPOILER_STYLES,
  STREET_CARS,
  WHEEL_STYLES,
  buildVehicle,
  buildVehicleLineup,
  vehicleStats,
} from '../src/vehicles/index.mjs';

function assertClosedFlatParts(built) {
  for (const part of built.meshes) {
    assert.equal(part.geometry.smooth, undefined, `${part.name} must stay flat-shaded`);
    assert.ok(signedMeshVolume(part.geometry) > 0, `${part.name} must have outward winding`);
  }
}

test('every vehicle archetype builds within PS2-era low-poly budget and rests cleanly on baseY', () => {
  for (const [name, preset] of Object.entries(ARCHETYPES)) {
    const built = buildVehicle({ archetype: name, baseY: 1.25, position: [2.5, -1.5], yawDeg: 25, occupants: false });
    assert.equal(built.id, name);
    assert.ok(built.meshes.length >= 8, `${name} should emit distinct material buckets`);
    assert.ok(built.stats.triangles >= 400 && built.stats.triangles <= 2200,
      `${name} triangle count ${built.stats.triangles} outside PS2-era low-poly budget`);
    assert.ok(Math.abs(built.stats.bounds.min[1] - 1.25) < 1e-4,
      `${name} should ground cleanly at baseY=1.25, got minY=${built.stats.bounds.min[1]}`);
    const body = BODY_STYLES[preset.body];
    assert.ok(built.stats.heightM >= body.heightM * 0.85 && built.stats.heightM <= body.heightM * 1.3,
      `${name} height ${built.stats.heightM}m out of range for ${body.heightM}m body`);
    assertClosedFlatParts(built);
  }
});

test('vehicle materials stay matte: no glossy PBR finishes', () => {
  for (const name of Object.keys(ARCHETYPES)) {
    for (const part of buildVehicle({ archetype: name }).meshes) {
      assert.ok(part.roughness >= 0.5, `${part.name} roughness ${part.roughness} is too glossy`);
      assert.ok((part.metalness ?? 0) <= 0.5, `${part.name} metalness ${part.metalness} is too metallic`);
    }
  }
});

test('all bodies, wheels, liveries, roofs, spoilers, palettes and overrides compose cleanly', () => {
  for (const body of Object.keys(BODY_STYLES)) {
    for (const wheels of WHEEL_STYLES) assertClosedFlatParts(buildVehicle({ body, wheels }));
    for (const livery of LIVERY_STYLES) assertClosedFlatParts(buildVehicle({ body, livery }));
    for (const roof of ROOF_STYLES) assertClosedFlatParts(buildVehicle({ body, roof }));
    for (const spoiler of SPOILER_STYLES) assertClosedFlatParts(buildVehicle({ body, spoiler, hoodScoop: true }));
    for (const palette of Object.keys(PALETTES)) assertClosedFlatParts(buildVehicle({ body, palette }));
  }
  const custom = buildVehicle({
    id: 'custom-ride', archetype: 'bayshore-muscle', colors: { paint: '#123456' }, scale: 1.2, steerDeg: -20,
  });
  assert.equal(custom.meshes.find(m => m.name === 'custom-ride--paint').color, '#123456');
  const stock = buildVehicle({ archetype: 'bayshore-muscle' });
  assert.ok(custom.stats.heightM > stock.stats.heightM * 1.15);
});

test('invalid vehicle parameters fail fast with descriptive errors', () => {
  assert.throws(() => buildVehicle({ archetype: 'hovercraft' }), /Unknown vehicle archetype/);
  assert.throws(() => buildVehicle({ body: 'tank' }), /Unknown vehicle body/);
  assert.throws(() => buildVehicle({ wheels: 'square' }), /Unknown vehicle wheels/);
  assert.throws(() => buildVehicle({ colors: { paint: 'red' } }), /Invalid hex color/);
  assert.throws(() => buildVehicle({ id: 'Bad_ID' }), /Invalid vehicle id/);
  assert.throws(() => buildVehicle({ scale: 9 }), /scale/);
  assert.throws(() => buildVehicle({ steerDeg: 90 }), /steerDeg/);
  assert.throws(() => buildVehicle({ position: [0] }), /position/);
});

test('gen:vehicle FBP node grounds a vehicle on an optional heightfield', async () => {
  const graph = {
    name: 'terrain-vehicle-test',
    context: 'sf-map',
    nodes: [
      {
        name: 'ground',
        type: 'terrain:surface',
        props: [{
          name: 'options',
          value: {
            grid: { columns: 3, rows: 3, origin: [-10, -10], spacing: [10, 10], heights: [5, 5, 5, 5, 5, 5, 5, 5, 5] },
            color: '#6f7c64',
          },
        }],
      },
      { name: 'cab', type: 'gen:vehicle', props: [{ name: 'options', value: { archetype: 'fog-city-taxi', position: [0, 0] } }] },
      { name: 'district', type: 'scene:compose' },
    ],
    edges: [
      { src: { node: 'ground', port: 'heightfield' }, dst: { node: 'cab', port: 'heightfield' } },
      { src: { node: 'ground', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
      { src: { node: 'cab', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
    ],
  };
  const { scenes } = await executeDistrict(graph, {}, { offline: true });
  const layer = scenes.get('district').find(l => l.id === 'cab');
  assert.ok(layer);
  const minY = Math.min(...layer.meshes.map(m => m.boundsMeters.min[1]));
  assert.ok(Math.abs(minY - 5) < 1e-4, `expected vehicle grounded on 5m heightfield, got ${minY}`);

  const dem = {
    datumM: 0,
    tiles: 1,
    bytes: 0,
    grid: { columns: 3, rows: 3, origin: [-10, -10], spacing: [10, 10], heights: [10, 12, 14, 10, 12, 14, 10, 12, 14] },
  };
  const { layers } = placeTerrainLayers(dem, [], [{ id: 'cab', meshes: buildVehicle({ archetype: 'fog-city-taxi' }).meshes }]);
  const placed = vehicleStats(layers[0].meshes);
  assert.ok(placed.heightM > 1.3, `vehicle should keep full 3D height on live terrain, got ${placed.heightM}`);
  assert.ok(placed.bounds.min[1] >= 11.5 && placed.bounds.min[1] <= 12.5,
    `vehicle should seat on ~12m terrain, got ${placed.bounds.min[1]}`);
});

test('high-roof cargo van is longer and taller than the panel van and has an optional rack', () => {
  const archetype = 'high-roof-cargo-van';
  const bare = buildVehicle({ archetype, roof: 'none' });
  const rack = buildVehicle({ archetype });
  const panel = buildVehicle({ archetype: 'mission-van' });
  assert.ok(bare.stats.heightM > panel.stats.heightM + 0.4);
  assert.ok(bare.stats.lengthM > panel.stats.lengthM + 1.5);
  assert.ok(rack.stats.heightM > bare.stats.heightM);
  assert.equal(rack.spec.roof, 'rack');
});

test('the unbranded cargo van has a raked windshield across the full cab', () => {
  const { meshes } = buildVehicle({ archetype: 'high-roof-cargo-van', roof: 'none' });
  const { positions } = meshes.find(({ name }) => name.endsWith('--glass')).geometry;
  const windshield = [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3);
    if (Math.abs(x) < 0.8) windshield.push({ x, y, z });
  }
  assert.ok(windshield.some(({ x }) => x < -0.68) && windshield.some(({ x }) => x > 0.68));
  const lowest = windshield.reduce((a, b) => a.y < b.y ? a : b);
  const highest = windshield.reduce((a, b) => a.y > b.y ? a : b);
  assert.ok(highest.y - lowest.y > 0.75 && lowest.z - highest.z > 0.65);
});

test('the high-roof van two-tone livery paints both rockers without changing the trim', () => {
  const options = { archetype: 'high-roof-cargo-van', colors: { accent: '#78613e' } };
  const plain = buildVehicle({ ...options, livery: 'none' });
  const dressed = buildVehicle({ ...options, livery: 'two-tone' });
  const part = (van, slot) => van.meshes.find(({ name }) => name.endsWith(`--${slot}`));
  assert.equal(part(plain, 'accent'), undefined);
  const accent = part(dressed, 'accent');
  assert.equal(accent?.color, '#78613e');
  assert.ok(accent.boundsMeters.min[0] < -0.8 && accent.boundsMeters.max[0] > 0.8);
  assert.ok(accent.boundsMeters.max[1] < 1, 'accent stays on the lower body');
  assert.deepEqual(part(dressed, 'trim'), part(plain, 'trim'));
});

test('coastal convertible has an open cockpit, four rear lamps and optional occupants and surfboard', () => {
  const archetype = 'coastal-convertible';
  const part = (car, slot) => car.meshes.find(({ name }) => name.endsWith(`--${slot}`));
  const bare = buildVehicle({ archetype, occupants: false });
  const glass = part(bare, 'glass');
  assert.ok(glass.boundsMeters.min[2] > 0, 'only the front windscreen has glass');
  assert.equal(glass.opacity, bare.spec.glassOpacity);
  assert.ok(part(bare, 'interior'));
  const tailXs = part(bare, 'tail').geometry.positions.filter((_, i) => i % 3 === 0);
  for (const x of [-0.81, -0.58, 0.58, 0.81]) {
    assert.ok(tailXs.some(value => Math.abs(value - x) < 0.014));
  }
  assert.equal(part(bare, 'board'), undefined);
  assert.deepEqual(bare.occupants, []);
  const dressed = buildVehicle({ archetype, occupants: true, surfboard: true });
  assert.ok(dressed.meshes.some(({ name }) => name.startsWith(`${archetype}-driver--`)));
  for (const detail of ['board', 'stringer']) assert.ok(part(dressed, detail));
  assertClosedFlatParts(dressed);
});

test('showcase vehicle-lineup scenes compile and evaluate with all nine vehicles', async () => {
  const entries = await sceneEntries();
  for (const name of ['vehicle-lineup', 'vehicle-lineup-closeup', 'vehicle-lineup-rear']) {
    assert.ok(entries.has(name), `missing scene entry ${name}`);
    const text = await buildScene(name, entries.get(name), { offline: true });
    const frame = checkScene(name, text);
    for (const { id } of SHOWCASE_LINEUP) {
      assert.ok(frame.objects.some(({ path }) => path.includes(`${id}--paint`)), `${name} missing vehicle ${id}`);
    }
  }
  const lineup = buildVehicleLineup(SHOWCASE_LINEUP);
  assert.equal(lineup.vehicles.length, 9);
});

test('street showcase asphalt contains every tire and bay line', async () => {
  const { graph } = (await sceneEntries()).get('vehicle-lineup');
  const { scenes } = await executeDistrict(graph, {}, { offline: true });
  const { meshes } = scenes.get('district').find(({ id }) => id === 'lineup');
  const asphalt = meshes.find(({ name }) => name === 'street-asphalt').boundsMeters;
  for (const { name, boundsMeters: { min, max } } of meshes.filter(({ name }) =>
    name.endsWith('--tire') || name.startsWith('street-bay-line-'))) {
    for (const axis of [0, 2]) assert.ok(min[axis] >= asphalt.min[axis] && max[axis] <= asphalt.max[axis], name);
  }
});

test('DeLorean is a two-seat street preset with the DMC-12 dimensions and detail parts', () => {
  const type = 'delorean-dmc-12';
  assert.ok(STREET_CARS.includes(type));
  assert.ok(CAR_TYPES.includes(type));
  assert.equal(carLabel(type), 'DeLorean DMC-12');
  const asset = new CarAsset({ type, occupants: false, blobShadow: false });
  const { spec, stats, meshes } = asset.model;
  const { lengthM, widthM, heightM, wheelbaseM } = spec.body;
  assert.deepEqual([lengthM, widthM, heightM, wheelbaseM], [4.27, 1.85, 1.14, 2.41]);
  const size = stats.bounds.max.map((value, i) => value - stats.bounds.min[i]);
  [widthM, heightM, lengthM].forEach((value, i) => assert.ok(Math.abs(size[i] - value) < 0.015));
  assert.deepEqual(spec.seats.map(({ id }) => id), ['driver', 'front-passenger']);
  assert.equal(spec.wheels, 'turbine');
  const bySlot = Object.fromEntries(meshes.map(mesh => [mesh.name.split('--')[1], mesh]));
  assert.equal(bySlot.glass.opacity, 0.23);
  assert.equal(bySlot.light.geometry.indices.length / 36, 4);
  assert.ok(bySlot.light.boundsMeters.min[2] > 2);
  assert.ok(bySlot.tail.boundsMeters.max[2] < -2);
  assert.ok(bySlot.seat && bySlot.seatLight && bySlot.interior);
  assert.equal(asset.configure({ color: '#456789' }).meshes.find(({ name }) => name.endsWith('--paint')).color, '#456789');
});

test('DeLorean detail views compile with their own cameras and asset', async () => {
  const entries = await sceneEntries();
  for (const [angle, camera] of [['front', 'DeloreanFront'], ['side', 'DeloreanSide'], ['rear', 'DeloreanRear']]) {
    const name = `vehicle-lineup-delorean-${angle}`;
    const frame = checkScene(name, await buildScene(name, entries.get(name), { offline: true }));
    assert.ok(frame.objects.some(({ path }) => path === `/obj/${camera}`));
    assert.ok(frame.objects.some(({ path }) => path === '/obj/delorean--glass'));
  }
});

test('DeLorean fastback louvers stay below the roof profile and door glass stays clear above the toll window', () => {
  const asset = new CarAsset({ type: 'delorean-dmc-12', occupants: false });
  const { body } = asset.model.spec;
  const { rearBase, rearTop, frontTop } = body.cabin;
  assert.ok(rearBase >= 0.10 && frontTop - rearTop <= 0.15);
  const vertices = asset.model.meshes.find(({ name }) => name.endsWith('--trim')).geometry.positions;
  let louverVertices = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const [x, y, z] = vertices.slice(i, i + 3);
    const along = z / body.lengthM + 0.5;
    if (Math.abs(x) < 0.77 && along > rearBase + 0.02 && along < rearTop - 0.015 && y > body.deckM) {
      const height = body.deckM + (body.heightM - body.deckM) * (along - rearBase) / (rearTop - rearBase);
      assert.ok(y < height, `louver vertex at ${z} protrudes above the fastback`);
      louverVertices++;
    }
  }
  assert.ok(louverVertices > 0);
  const visual = createCarVisual(asset);
  try {
    const y = body.beltM + (body.heightM - body.beltM) * 0.345;
    const ray = new Raycaster(new Vector3(2, y, 0.59), new Vector3(-1, 0, 0));
    const [pane] = ray.intersectObject(visual.root, true);
    assert.equal(pane?.object.material.transparent, true);
  } finally {
    visual.dispose();
  }
});

test('robotaxi lineup evaluates distinct self-driving bodies with optional sensor rigs', async () => {
  assert.ok(STREET_CARS.length >= 5);
  assert.ok(SELF_DRIVING_CARS.length >= 3);
  const bodies = new Set(), rigs = new Set();
  const name = 'vehicle-lineup-robotaxis';
  const frame = checkScene(name, await buildScene(name, (await sceneEntries()).get(name), { offline: true }));
  for (const archetype of SELF_DRIVING_CARS) {
    const { body, sensors } = ARCHETYPES[archetype];
    bodies.add(body);
    rigs.add(sensors);
    for (const slot of ['sensorShell', 'sensorLens']) {
      assert.ok(frame.objects.some(({ path }) => path.includes(`${archetype}--${slot}`)));
      const bare = buildVehicle({ archetype, sensors: 'none' });
      assert.ok(!bare.meshes.some(({ name }) => name.endsWith(`--${slot}`)));
    }
  }
  assert.equal(bodies.size, SELF_DRIVING_CARS.length);
  assert.equal(rigs.size, SELF_DRIVING_CARS.length);
  assert.throws(() => buildVehicle({ body: 'motorcycle', sensors: 'lidar-dome' }), /closed car body/);
});

test('the I-Pace uses sketch proportions and offers an independent blue sensor livery', () => {
  const car = new CarAsset({ type: 'waymo-i-pace' });
  const { body, palette } = car.model.spec;
  assert.deepEqual([body.lengthM, body.widthM, body.heightM, body.wheelbaseM], [4.75, 1.93, 1.66, 2.90]);
  assert.equal(body.rimRadiusM * 2, 0.5588);
  assert.equal(palette.paint, '#efe6d6');
  assert.equal(body.beltM, 0.95);
  const roof = body.cabin.fastback;
  assert.ok(roof.every(([z, y], i) => i === 0 || (z > roof[i - 1][0] && y > roof[i - 1][1])));
  assert.ok(car.model.stats.heightM - body.heightM > 0.47);
  for (const slot of ['seat', 'seatLight', 'cabinLight']) {
    assert.ok(car.model.meshes.some(({ name, color }) => name.endsWith(`--${slot}`) && color));
  }
  assert.ok(car.model.meshes.some(({ name, opacity }) => name.endsWith('--glass') && opacity < 0.5));
  assert.ok(car.model.meshes.some(({ name }) => name.endsWith('--badge')));
  const blue = car.configure({ livery: 'waymo-blue' });
  assert.equal(blue.spec.palette.paint, palette.paint);
  assert.notEqual(blue.spec.palette.sensorShell, palette.sensorShell);
  assert.notEqual(blue.spec.palette.sensorLens, palette.sensorLens);
  const plain = car.configure({ livery: 'none', sensors: 'none' });
  assert.ok(!plain.meshes.some(({ name }) => name.endsWith('--badge') || name.includes('--sensor')));
  assert.ok(Math.abs(plain.stats.heightM - body.heightM) < 0.02);
  const roofPanel = plain.meshes.find(({ name }) => name.endsWith('--vinyl'));
  assert.equal(roofPanel.opacity, undefined);
  assert.ok(roofPanel.boundsMeters.max[1] >= body.heightM);
  const ring = plain.meshes.find(({ name }) => name.endsWith('--cabinLight')).boundsMeters;
  assert.ok(ring.max[0] - ring.min[0] < 0.25);
  assert.ok(ring.min[1] > body.heightM - 0.03);
  const visual = createCarVisual(car);
  try {
    for (const along of [0.30, 0.40, 0.52, 0.58]) {
      const next = roof.findIndex(([z]) => along < z);
      const [z0, y0] = roof[next - 1], [z1, y1] = roof[next];
      const rise = y0 + (y1 - y0) * (along - z0) / (z1 - z0);
      const y = body.beltM + (body.heightM - body.beltM) * rise - 0.04;
      const [edge] = new Raycaster(new Vector3(3, y, (along - 0.5) * body.lengthM), new Vector3(-1, 0, 0))
        .intersectObject(visual.root, true);
      assert.equal(new Color().fromBufferAttribute(edge.object.geometry.getAttribute('color'), edge.face.a).getHexString(),
        palette.paint.slice(1), `body-colored roof edge at ${along}`);
    }
  } finally {
    visual.dispose();
  }
  assert.throws(() => car.configure({ type: 'sunset-sedan', livery: 'waymo-blue' }), /Unknown vehicle livery/);
});

test('a car asset can swap its body, paint and livery without losing valid state on bad input', () => {
  const car = new CarAsset({ type: 'coastal-convertible', occupants: true });
  const { spec: original } = car.model;
  car.configure({ color: '#FFAABB', livery: 'racing-stripes' });
  assert.equal(car.model.spec.palette.paint, '#FFAABB');
  assert.notEqual(car.model.spec.palette.paintShade, original.palette.paintShade);
  assert.equal(car.model.spec.livery, 'racing-stripes');
  car.configure({ color: null });
  assert.equal(car.model.spec.palette.paint, original.palette.paint);
  const waymo = car.configure({ type: 'waymo-i-pace', occupants: false });
  assert.equal(waymo.spec.sensors, 'lidar-dome');
  assert.equal(waymo.spec.occupants, false);
  assert.equal(waymo.spec.livery, 'waymo');
  assert.throws(() => car.configure({ color: 'hot pink' }), /hex color/);
  assert.throws(() => car.configure({ type: 'twin-peaks-chopper' }), /Unknown car asset type/);
  assert.equal(car.model, waymo);
});

test('every car uses the shared translucent glass over an open windshield aperture', () => {
  const asset = new CarAsset();
  const visual = createCarVisual(asset);
  try {
    for (const type of CAR_TYPES) {
      const { spec, meshes } = asset.configure({ type });
      const { body } = spec;
      const glass = meshes.find(({ name }) => name.endsWith('--glass'));
      assert.equal(glass.color, '#73869b', type);
      assert.equal(glass.opacity, 0.23, type);
      visual.sync();
      const height = (body.windows === 'cargo' ? body.heightM * 0.74
        : body.beltM + (body.heightM - body.beltM) * 0.63) + spec.rideHeightM;
      const front = new Raycaster(new Vector3(0, height, body.lengthM), new Vector3(0, 0, -1));
      const [pane, ...behind] = front.intersectObject(visual.root, true);
      assert.equal(pane?.object.material.transparent, true, type);
      assert.equal(pane.object.material.depthWrite, false, type);
      assert.ok(behind.every(hit => hit.object.material.transparent || hit.distance - pane.distance > 0.10), type);
    }
    const custom = asset.configure({ type: 'sunset-sedan', glassOpacity: 0.4, colors: { glass: '#728498' } });
    const glass = custom.meshes.find(({ name }) => name.endsWith('--glass'));
    assert.equal(glass.opacity, 0.4);
    assert.equal(glass.color, '#728498');
    assert.throws(() => asset.configure({ glassOpacity: 1.1 }), /glassOpacity/);
  } finally {
    visual.dispose();
  }
});

test('I-Pace racing stripes sit on the hood and both fastback roof slopes', () => {
  const asset = new CarAsset({ type: 'waymo-i-pace', livery: 'none', sensors: 'none' });
  const { body, palette } = asset.model.spec;
  const visual = createCarVisual(asset);
  const sample = () => [0.29, 0.44, 0.86, 0.91].map(along => {
    const above = new Vector3(0.15, 3, (along - 0.5) * body.lengthM);
    const [hit] = new Raycaster(above, new Vector3(0, -1, 0)).intersectObject(visual.root, true);
    const color = new Color().fromBufferAttribute(hit.object.geometry.getAttribute('color'), hit.face.a).getHexString();
    return { height: hit.point.y, color };
  });
  try {
    const unpainted = sample();
    asset.configure({ livery: 'racing-stripes' });
    visual.sync();
    for (const [{ height, color }, plain] of sample().map((hit, i) => [hit, unpainted[i]])) {
      assert.notEqual(plain.color, palette.accent.slice(1));
      assert.equal(color, palette.accent.slice(1));
      assert.ok(height > plain.height && height < plain.height + 0.01);
    }
  } finally {
    visual.dispose();
  }
});

test('closed cars put Driver POV ahead of opaque glass or inside a clear glazed cabin', () => {
  const asset = new CarAsset({ type: 'coastal-convertible' });
  assert.equal(carDriverEye(asset.model.spec), undefined);
  const visual = createCarVisual(asset);
  const eyes = new Set();
  try {
    for (const type of CAR_TYPES.filter(type => type !== 'coastal-convertible')) {
      const { spec, meshes } = asset.configure({ type });
      const eye = carDriverEye(spec);
      eyes.add(eye.join(','));
      visual.sync();
      const ahead = new Raycaster(new Vector3(...eye), new Vector3(0, 0, 1));
      const visible = ahead.intersectObject(visual.root, true);
      if (spec.body.driverEye) {
        assert.ok(visible.length > 0, type);
        assert.ok(visible.every(({ object }) => object.material.transparent), type);
        for (const dx of [-0.30, 0, 0.20]) {
          const road = new Raycaster(new Vector3(...eye), new Vector3(dx, -0.23, 1).normalize(), 0, 1.7);
          assert.ok(road.intersectObject(visual.root, true).every(({ object }) => object.material.transparent), type);
        }
        const light = meshes.find(({ name }) => name.endsWith('--cabinLight'));
        const rim = new Vector3(light.boundsMeters.max[0] - 0.009, light.centerY, light.center[1]);
        const toLight = rim.sub(new Vector3(...eye));
        const roof = new Raycaster(new Vector3(...eye), toLight.clone().normalize());
        const [firstHit] = roof.intersectObject(visual.root, true);
        assert.ok(firstHit && Math.abs(firstHit.distance - toLight.length()) < 0.01, type);
      } else {
        assert.equal(visible.length, 0, type);
      }
      assert.ok(new Raycaster(new Vector3(...eye), new Vector3(0, 0, -1))
        .intersectObject(visual.root, true).length > 0, type);
    }
    assert.ok(eyes.size >= 7);
  } finally {
    visual.dispose();
  }
});
