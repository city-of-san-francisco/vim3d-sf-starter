import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACCESSORY_STYLES,
  ARCHETYPES,
  BACKPACK_STYLES,
  BUILDS,
  CHARACTER_TEXTURE_BUILDERS,
  HAIR_STYLES,
  HAT_STYLES,
  OUTERWEAR_STYLES,
  PALETTES,
  POSES,
  SHOWCASE_LINEUP,
  buildCharacter,
  buildCharacterLineup,
  characterStats,
  encodePng,
  facetedBox,
  facetedDome,
  facetedPrism,
  signedMeshVolume,
} from '../src/characters/index.mjs';
import { executeDistrict } from '../src/map-graph.mjs';
import { buildScene, checkScene, sceneEntries } from '../src/scene.mjs';
import { placeTerrainLayers } from '../src/terrain-preview.mjs';

test('low-poly primitives emit outward-facing flat-shaded meshes with positive volume', () => {
  const primitives = [
    facetedBox(0.4, 0.6, 0.3),
    facetedBox(0.4, 0.6, 0.3, { origin: 'bottom', chamfer: 0.25 }),
    facetedPrism(0.12, 0.12, 0.18, 0.18, 0.5, { sides: 6 }),
    facetedDome(0.2, 0.15, 0.2, { sides: 8, bands: 3 }),
  ];
  for (const mesh of primitives) {
    assert.equal(mesh.primitive, 'mesh');
    assert.equal(mesh.smooth, undefined);
    assert.ok(mesh.indices.length >= 12);
    assert.ok(signedMeshVolume(mesh) > 0, `expected positive outward volume, got ${signedMeshVolume(mesh)}`);
  }
});

test('every character archetype builds within PS2-era low-poly budget and rests cleanly on baseY', () => {
  for (const [name, preset] of Object.entries(ARCHETYPES)) {
    const built = buildCharacter({ archetype: name, baseY: 1.25, position: [2.5, -1.5], yawDeg: 25 });
    assert.equal(built.id, name);
    assert.ok(built.meshes.length >= 6, `${name} should emit distinct material buckets`);
    assert.ok(built.stats.triangles >= 250 && built.stats.triangles <= 2600,
      `${name} triangle count ${built.stats.triangles} outside PS2-era low-poly budget`);
    const face = built.meshes.find(m => m.name.endsWith('--face'));
    assert.ok(face, `${name} should emit a UV-mapped face mesh`);
    assert.equal(face.material, preset.stubble ? 'ps2-face-stubble' : 'ps2-face');
    assert.equal(face.tint, true);
    assert.ok(Array.isArray(face.geometry.uvs) && face.geometry.uvs.length > 0, `${name} face should have UVs`);
    assert.ok(Array.isArray(face.geometry.colors) && face.geometry.colors.length === face.geometry.positions.length,
      `${name} face should carry baked vertex lighting colors`);
    assert.ok(Math.abs(built.stats.bounds.min[1] - 1.25) < 1e-4,
      `${name} should ground cleanly at baseY=1.25, got minY=${built.stats.bounds.min[1]}`);
    const expectedH = BUILDS[preset.build].heightM;
    assert.ok(built.stats.heightM >= expectedH * 0.85 && built.stats.heightM <= expectedH * 1.22,
      `${name} height ${built.stats.heightM}m out of range for ${expectedH}m build`);
    for (const part of built.meshes) {
      assert.equal(part.geometry.smooth, undefined, `${part.name} must stay flat-shaded`);
      assert.ok(signedMeshVolume(part.geometry) > 0, `${part.name} must have outward winding`);
    }
  }
});

test('all parameterized parts, poses, builds, palettes, and custom overrides compose cleanly', () => {
  for (const outerwear of OUTERWEAR_STYLES) {
    const { meshes } = buildCharacter({ id: `ow-${outerwear}`, outerwear });
    assert.ok(meshes.length > 0);
  }
  for (const hair of HAIR_STYLES) {
    const { meshes } = buildCharacter({ id: `hair-${hair}`, hair, hat: 'none' });
    assert.ok(meshes.length > 0);
  }
  for (const hat of HAT_STYLES) {
    const { meshes } = buildCharacter({ id: `hat-${hat}`, hat });
    assert.ok(meshes.length > 0);
  }
  for (const backpack of BACKPACK_STYLES) {
    const { meshes } = buildCharacter({ id: `pack-${backpack}`, backpack });
    assert.ok(meshes.length > 0);
  }
  for (const accessory of ACCESSORY_STYLES) {
    const { stats } = buildCharacter({ id: `acc-${accessory}`, accessory, pose: accessory === 'skateboard-ride' ? 'skate-ride' : 'idle' });
    assert.ok(Math.abs(stats.bounds.min[1]) < 1e-4, `${accessory} should ground at y=0`);
  }
  for (const pose of Object.keys(POSES)) {
    const { stats } = buildCharacter({ id: `pose-${pose}`, pose });
    assert.ok(Math.abs(stats.bounds.min[1]) < 1e-4, `pose ${pose} should ground at y=0`);
  }
  for (const palette of Object.keys(PALETTES)) {
    const { meshes } = buildCharacter({
      id: `pal-${palette}`,
      palette,
      sunglasses: true,
      accessory: 'skateboard-carry',
      colors: { outerwear: '#123456', eye: '#334455', grip: '#445566' },
    });
    assert.equal(meshes.find(m => m.name.endsWith('--outerwear')).color, '#123456');
    assert.equal(meshes.find(m => m.name.endsWith('--eye')).color, '#334455');
    assert.equal(meshes.find(m => m.name.endsWith('--grip')).color, '#445566');
  }
  for (const [name, buildTex] of Object.entries(CHARACTER_TEXTURE_BUILDERS)) {
    const png = encodePng(buildTex());
    assert.equal(png.subarray(0, 4).toString('hex'), '89504e47', `${name} should encode a valid PNG header`);
    assert.ok(png.length > 500 && png.length < 32768, `${name} should stay compact low-res`);
  }
});

test('skateboard-ride grounds board wheels at baseY and places rider above deck', () => {
  const built = buildCharacter({
    id: 'skater-ride',
    archetype: 'mission-skater',
    pose: 'skate-ride',
    accessory: 'skateboard-ride',
    baseY: 2.0,
  });
  const boardParts = built.meshes.filter(m => m.name.includes('--board-'));
  const sole = built.meshes.find(m => m.name.endsWith('--sole'));
  assert.ok(boardParts.length >= 3);
  assert.ok(sole);
  const boardMinY = Math.min(...boardParts.map(m => m.boundsMeters.min[1]));
  assert.ok(Math.abs(boardMinY - 2.0) < 1e-4);
  assert.ok(sole.boundsMeters.min[1] > 2.05, 'rider soles should sit on top of skateboard deck');
  const deck = built.meshes.find(m => m.name.endsWith('--board-accessory'));
  const soleCenterX = (sole.boundsMeters.min[0] + sole.boundsMeters.max[0]) / 2;
  const soleCenterZ = (sole.boundsMeters.min[2] + sole.boundsMeters.max[2]) / 2;
  assert.ok(soleCenterX >= deck.boundsMeters.min[0] && soleCenterX <= deck.boundsMeters.max[0],
    'rider stance center X should sit over skateboard deck');
  assert.ok(soleCenterZ >= deck.boundsMeters.min[2] && soleCenterZ <= deck.boundsMeters.max[2],
    'rider stance center Z should sit over skateboard deck');

  // Verify carried skateboard is gripped by the hand rather than floating apart
  const carried = buildCharacter({ archetype: 'mission-skater' });
  const skin = carried.meshes.find(m => m.name.endsWith('--skin'));
  const board = carried.meshes.find(m => m.name.endsWith('--accessory'));
  const overlapX = Math.min(skin.boundsMeters.max[0], board.boundsMeters.max[0]) - Math.max(skin.boundsMeters.min[0], board.boundsMeters.min[0]);
  const overlapY = Math.min(skin.boundsMeters.max[1], board.boundsMeters.max[1]) - Math.max(skin.boundsMeters.min[1], board.boundsMeters.min[1]);
  assert.ok(overlapX > 0 && overlapY > 0, `carried skateboard should contact the left hand (overlapX=${overlapX}, overlapY=${overlapY})`);
});

test('invalid character parameters fail fast with descriptive errors', () => {
  assert.throws(() => buildCharacter({ archetype: 'cyberpunk' }), /Unknown character archetype/);
  assert.throws(() => buildCharacter({ pose: 'backflip' }), /Unknown character pose/);
  assert.throws(() => buildCharacter({ outerwear: 'cape' }), /Unknown character outerwear/);
  assert.throws(() => buildCharacter({ heightM: 5 }), /heightM/);
  assert.throws(() => buildCharacter({ colors: { skin: 'red' } }), /Invalid hex color/);
  assert.throws(() => buildCharacter({ id: 'Bad_ID' }), /Invalid character id/);
});

test('gen:character FBP node samples optional heightfield to ground character on sloped terrain', async () => {
  const graph = {
    name: 'terrain-character-test',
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
      {
        name: 'commuter',
        type: 'gen:character',
        props: [{ name: 'options', value: { archetype: 'fog-hoodie', position: [0, 0] } }],
      },
      { name: 'district', type: 'scene:compose' },
    ],
    edges: [
      { src: { node: 'ground', port: 'heightfield' }, dst: { node: 'commuter', port: 'heightfield' } },
      { src: { node: 'ground', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
      { src: { node: 'commuter', port: 'layer' }, dst: { node: 'district', port: 'layers' } },
    ],
  };
  const { scenes } = await executeDistrict(graph, {}, { offline: true });
  const characterLayer = scenes.get('district').find(layer => layer.id === 'commuter');
  assert.ok(characterLayer);
  const minY = Math.min(...characterLayer.meshes.map(m => m.boundsMeters.min[1]));
  assert.ok(Math.abs(minY - 5) < 1e-4, `expected character grounded on 5m heightfield, got ${minY}`);

  // Also verify live terrain placement seats the character rigidly instead of draping vertices flat
  const dem = {
    datumM: 0,
    tiles: 1,
    bytes: 0,
    grid: { columns: 3, rows: 3, origin: [-10, -10], spacing: [10, 10], heights: [10, 12, 14, 10, 12, 14, 10, 12, 14] },
  };
  const { layers } = placeTerrainLayers(dem, [], [{ id: 'commuter', meshes: buildCharacter({ archetype: 'fog-hoodie', position: [0, 0] }).meshes }]);
  const placedStats = characterStats(layers[0].meshes);
  assert.ok(placedStats.heightM > 1.5, `character should keep full 3D height on live terrain, got ${placedStats.heightM}`);
  assert.ok(placedStats.bounds.min[1] >= 11.5 && placedStats.bounds.min[1] <= 12.5,
    `character should seat on ~12m terrain, got ${placedStats.bounds.min[1]}`);
});

test('showcase character-lineup scenes compile and evaluate with all six variations', async () => {
  const entries = await sceneEntries();
  for (const name of ['character-lineup', 'character-lineup-closeup', 'character-lineup-rear']) {
    assert.ok(entries.has(name), `missing scene entry ${name}`);
    const text = await buildScene(name, entries.get(name), { offline: true });
    const frame = checkScene(name, text);
    for (const { id } of SHOWCASE_LINEUP) {
      assert.ok(frame.objects.some(({ path }) => path.includes(`${id}--outerwear`)),
        `${name} missing character ${id}`);
    }
  }
  const lineup = buildCharacterLineup(SHOWCASE_LINEUP);
  assert.equal(lineup.characters.length, 6);
});

test('PS2 lineup variants keep the studio floor and populate it procedurally', async () => {
  const entries = await sceneEntries();
  for (const name of ['character-lineup', 'character-lineup-closeup', 'character-lineup-rear']) {
    const frame = checkScene(name, await buildScene(name, entries.get(name), { offline: true, style: 'ps2' }));
    const paths = frame.objects.map(({ path }) => path);
    assert.ok(paths.includes('/obj/studio-floor'), `${name} is missing the stage`);
    assert.ok(paths.some(path => /^\/obj\/ped-\d+--face$/.test(path)), `${name} is missing its procedural cast`);
    assert.ok(SHOWCASE_LINEUP.every(({ id }) => !paths.includes(`/obj/${id}--face`)));
  }
});

test('PS2 lineup cameras share exactly the same seeded character geometry', async () => {
  const entries = await sceneEntries();
  const variants = await Promise.all(['character-lineup', 'character-lineup-closeup', 'character-lineup-rear'].map(name =>
    buildScene(name, entries.get(name), { offline: true, style: 'ps2', seed: 'shared' })));
  const cameras = variants.map(text => text.match(/^view camera (.+)$/m)[1]);
  assert.equal(new Set(cameras).size, variants.length);
  const casts = variants.map(text => text.match(/^node \/geo\/ped-\d+--[^\n]+ geo:mesh\nset positions .+$/gm));
  assert.ok(casts[0]?.length);
  for (const cast of casts.slice(1)) assert.deepEqual(cast, casts[0]);
});
