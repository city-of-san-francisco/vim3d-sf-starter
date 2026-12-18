/**
 * The city the explorer draws, streamed round a camera, as a part any host with a Fly for Fog `Stage` can mount: the sea
 * world and the fog, the parks, the game's ground, facades, row houses, trees and lamps, the far city out to 5.6 km, the
 * Bay Bridge and Alcatraz, and City Drive's streamed tiles and traffic.
 *
 * `createFogCity` resolves once the sea and the fog are worked out and the parks are read; the streamed tiles then arrive
 * as `update` moves round the camera. The explorer (`explore.mjs`) and the game's driving mode (`../game-fog.mjs`) both
 * mount it. Heights it reports are metres above the sea; the streamed city sits `datum` metres up, so the sea is at nought.
 */
import { readTerrarium } from '@constructive-3d/tiles';
import { Group, Mesh, Vector3 } from 'three';
import { cityDriveBounds, cityDriveOrigin } from '../city-drive-config.mjs';
import { isStreamedLandmarkFootprint } from '../city-drive-landmarks.mjs';
import { createCityDriveWorld } from '../city-drive-world.mjs';
import { driveLampPlacements } from '../drive-streetlights.mjs';
import { driveTileKey, driveTilesAt } from '../city-drive-tiles.mjs';
import { terrariumUrl } from '../dem.mjs';
import { localProjection } from '../geometry.mjs';
import { buildingData, createFacadeMaterial, extrude } from './buildings.mjs';
import { CoverMap } from './cover.mjs';
import { createDataSfCells } from './datasf-cells.mjs';
import { FarCity } from './far.mjs';
import { Houses } from './houses.mjs';
import { createGroundMaterial } from './ground.mjs';
import { buildMidground, createTileCoverage } from './midground.mjs';
import { buildGroundTextures } from './textures.mjs';
import { ExploreLandmarks, buildAlcatraz, buildBayBridge } from './landmarks.mjs';
import { Lamps, litByLamps } from './lamps.mjs';
import { buildSeaWorld } from './sea.mjs';
import { CYPRESS, EUCALYPTUS, ROUND, Trees } from './trees.mjs';

const [lon, lat] = cityDriveOrigin;
const projection = localProjection(cityDriveOrigin);
const toScene = ([la, lo, y]) => { const [x, z] = projection.scene(projection.eastNorth([lo, la])); return [x, y, z]; };

/**
 * Mounts the city in `scene` for `stage` to draw. `radius` is how far streamed tiles reach, `farRadius` how far the far city
 * reaches, and `traffic` how many of City Drive's cars keep to the streets round the camera, placed from `seed`.
 */
export async function createFogCity({ stage, scene, radius = 900, farRadius = 5600, traffic = 20, seed, onProgress, notice = console.warn }) {
  // Terrarium measures heights from the ground at the origin. The city is lifted by that much, so the sea is at nought.
  const { datum } = await readTerrarium({ url: terrariumUrl, origin: { lon, lat, elevation: 0 }, sceneBounds: [-8, -8, 8, 8],
    zoom: 14, spacing: 8, maxTiles: 4 }, { signal: AbortSignal.timeout(30_000) });
  onProgress?.('Working out the sea, the swell and the fog');
  const sea = await buildSeaWorld({ origin: cityDriveOrigin, noise: stage.noise });
  stage.setWorld({ level: sea.level, side: sea.n, centre: sea.centre, size: sea.side, surf: sea.surf, karl: sea.karl });
  onProgress?.('Reading the parks');
  const cover = new CoverMap({ origin: cityDriveOrigin, sea });
  await cover.loadParks({ signal: AbortSignal.timeout(30_000) }).catch(error => notice(`Parks unavailable: ${error.message}`));
  const lamps = new Lamps(stage.sky, stage.world);
  scene.add(lamps.group);
  const night = stage.sky.uniforms.uLamps;
  const groundTextures = buildGroundTextures(stage.renderer.capabilities.getMaxAnisotropy());
  const ground = litByLamps(createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures }),
    { lamps, world: stage.world, night, key: 'ground' });
  const facade = createFacadeMaterial(stage.sky, lamps, stage.world);
  const coverage = createTileCoverage(sea);
  scene.add(buildMidground({ sea, material: createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures, horizon: coverage.uniforms }) }));
  const trees = new Trees({ sky: stage.sky, time: stage.time, solid: stage.noise.solid, cover, kindAt: woodsKind(), waterAt: sea.waterAt });
  const landmarks = new ExploreLandmarks(projection);
  const houses = new Houses({ sky: stage.sky, lamps, world: stage.world, projection });
  const bayBridge = buildBayBridge({ projection, land: sea.heightAt, material: landmarks.material });
  scene.add(bayBridge.mesh);
  lamps.addFixed(bayBridge.lights);
  scene.add(...buildAlcatraz({ projection, land: sea.heightAt, facade, material: landmarks.material }));
  // The buildings are drawn here, as the game draws them; the streamed city draws only its own landmarks' models.
  const skipBuilding = (feature, id) => landmarks.skip(feature, id) || isStreamedLandmarkFootprint(
    (feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates[0] : feature.geometry?.coordinates) ?? []);
  const loadedTiles = new Set();
  const dataSf = createDataSfCells(projection);
  /** Each loaded tile's own ground, which is finer than the sea world's. */
  const tileGround = new Map();
  /** The ground or the water under a point, whichever is higher, in metres above the sea. */
  const groundAt = (x, z) => {
    const local = tileGround.get(driveTileKey(x, z))?.(x, z);
    return Math.max(local != null ? local + datum : sea.heightAt(x, z), sea.waterAt(x, z));
  };
  /** A latitude, longitude and height above the ground as a scene point, and whether the ground under it is the fine one. */
  const placeAt = ([la, lo, above]) => {
    const [x, , z] = toScene([la, lo, 0]);
    return { point: [x, groundAt(x, z) + above, z], fine: tileGround.has(driveTileKey(x, z)) };
  };
  // The far city's squares plant their trees as balls of leaves, sparser than near, and give way to their streamed tiles.
  trees.hidden = tile => tile.startsWith('far:') && loadedTiles.has(tile.slice(4));
  const farSquares = ({ key, bounds: [minX, minZ] }) => {
    const squares = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const left = minX + i * 320, top = minZ + j * 320;
      squares.push({ key: driveTileKey(left + 1, top + 1), bounds: [left, top, left + 320, top + 320] });
    }
    return squares;
  };
  const far = new FarCity({ material: facade, projection, heightAt: sea.heightAt, bounds: cityDriveBounds, near: key => loadedTiles.has(key),
    skip: skipBuilding, radius: farRadius, onError: error => console.warn(error.message), read: dataSf.cell,
    onCanopy(cell, features) {
      cover.paintTile({ canopy: features });
      const rings = features.flatMap(feature => sceneRings(feature.geometry));
      for (const square of farSquares(cell)) {
        const [minX, minZ, maxX, maxZ] = square.bounds;
        const mine = rings.filter(([outline]) => outline[0][0] >= minX && outline[0][0] < maxX && outline[0][1] >= minZ && outline[0][1] < maxZ);
        trees.addTile(`far:${square.key}`, square.bounds, sea.heightAt, mine, [], { step: 14, farOnly: true });
      }
    },
    onDrop: cell => { for (const square of farSquares(cell)) trees.removeTile(`far:${square.key}`); },
  });
  scene.add(far.group);
  scene.add(trees.group);
  const root = new Group();
  root.name = 'explore-city';
  root.position.y = datum;
  root.updateMatrixWorld();
  scene.add(root);
  const sceneRings = geometry => (geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [])
    .map(rings => rings.map(ring => ring.map(coordinate => projection.scene(projection.eastNorth(coordinate)))));
  const city = createCityDriveWorld(root, {
    radius, flat: false, traffic, seed, streetlights: false, maxConcurrent: 6, readFeatures: dataSf.read,
    materialsBase: 'materials/',
    shapeTerrain: grid => sea.shape(grid, datum), onError: error => notice(String(error)),
    groundMaterial: ground,
    extraFeatures: [{ id: 'urban-tree-canopy', maxFeatures: 5000 }, { id: 'street-trees', maxFeatures: 5000 }],
    onTileAdded(result, data, cell) {
      const canopy = data.extra['urban-tree-canopy'].flatMap(feature => sceneRings(feature.geometry));
      cover.paintTile({ canopy: data.extra['urban-tree-canopy'], streets: data.streets, buildings: result.minimap.buildings });
      const street = data.extra['street-trees'].flatMap(({ geometry, properties }) => {
        if (geometry?.type !== 'Point') return [];
        const [x, z] = projection.scene(projection.eastNorth(geometry.coordinates));
        return [{ x, z, species: properties?.species, size: treeSize(properties?.dbhrange) }];
      });
      const built = landmarks.build({ bounds: cell.bounds, buildings: data.buildings, idOf: feature => String(feature.properties?.sf16_bldgid),
        heightAt: (x, z) => (result.terrainLoaded ? result.heightAt(x, z) : undefined) });
      if (built) result.tile.add(built);
      const tileHeight = (x, z) => (result.terrainLoaded ? result.heightAt(x, z) : undefined);
      const blocks = buildingData(data.buildings, { bounds: cell.bounds, skip: skipBuilding,
        toScene: coordinate => projection.scene(projection.eastNorth(coordinate)) });
      // Row houses are dressed as the game's houses near the camera, and stand as blocks further off.
      const { homes, others } = houses.sort(result.key, cell.bounds, blocks, result.roads.map(({ points }) => points), tileHeight);
      if (others.length) {
        const mesh = new Mesh(extrude(others, tileHeight), facade);
        mesh.name = 'explore-buildings';
        result.tile.add(mesh);
      }
      const homeBlocks = homes.length ? new Mesh(extrude(homes, tileHeight), facade) : null;
      if (homeBlocks) {
        homeBlocks.name = 'explore-house-blocks';
        result.tile.add(homeBlocks);
      }
      houses.place(result.key, result.tile, homeBlocks);
      lamps.addTile(result.key, cell.bounds, driveLampPlacements({ ...result, buildings: result.minimap.buildings }, 2026)
        .map(lamp => ({ ...lamp, y: lamp.y + datum })));
      loadedTiles.add(result.key);
      coverage.set(result.key, true);
      if (result.terrainLoaded) tileGround.set(result.key, (x, z) => result.heightAt(x, z));
      trees.addTile(result.key, cell.bounds, (x, z) => {
        const y = result.terrainLoaded ? result.heightAt(x, z) : undefined;
        return y == null ? null : y + datum;
      }, canopy, street);
    },
    onTileRemoved: result => {
      houses.remove(result.key);
      trees.removeTile(result.key);
      lamps.removeTile(result.key);
      loadedTiles.delete(result.key);
      coverage.set(result.key, false);
      tileGround.delete(result.key);
    },
    skipFootprint: () => true,
    decorateMaterials: materials => litByLamps(materials.road, { lamps, world: stage.world, night, key: 'road', strength: 1.1 }),
  });
  let horizon;
  // The horizon shell lays its sea bed flat at sea level, where the sea would not show. It goes a few metres under.
  const lowerHorizon = () => {
    const mesh = root.getObjectByName('horizon-terrain');
    if (!mesh || mesh === horizon) return;
    horizon = mesh;
    const positions = mesh.geometry.getAttribute('position');
    // So does any of it the sea world puts under water: the coarse terrain smears the shore out into the bay.
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i) + datum, water = sea.waterAt(positions.getX(i), positions.getZ(i)), wet = water !== -Infinity;
      if (y <= 0.05 || (wet && y < water + 1.5)) positions.setY(i, Math.min(y, wet ? water : 0) - 6 - datum);
    }
    positions.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
    // The horizon wears the game's ground too. Its own material knows which squares the streamed tiles cover; asking it
    // for its uniforms with an empty shader hands them over.
    const asked = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <clipping_planes_fragment>' };
    mesh.material.onBeforeCompile(asked);
    const { localCoverage, localBounds, localGrid } = asked.uniforms;
    mesh.material = createGroundMaterial({ cover: cover.texture, world: stage.world, textures: groundTextures, horizon: { localCoverage, localBounds, localGrid }, outside: true });
  };
  /**
   * The place in view has loaded: the streamed tiles round the eye, their trees and houses, and the far city out to 1.6 km.
   * The far city stands in for any streamed tile further off that is still on its way, so the view is whole without them.
   */
  const nearReady = p => Boolean(p) && driveTilesAt(p.x, p.z, 450, cityDriveBounds).every(({ key }) => loadedTiles.has(key))
      && !trees.growing && !houses.waiting(p) && far.loadedWithin(p.x, p.z, 1600);
  let frames = 0;
  const eye = new Vector3();
  return {
    city, sea, cover, trees, far, lamps, houses, landmarks, datum, projection, loadedTiles,
    groundAt, placeAt, nearReady,
    /**
     * The streamed tiles round `camera`, and what grows on them. `hurry` grows trees and dresses houses many at a time,
     * for while a view is covered; `player` is the driven car, which City Drive's cars keep clear of.
     */
    update(camera, dt, { hurry = false, player } = {}) {
      const p = camera.getWorldPosition(eye);
      city.update(p.x, p.z);
      city.updateLandmarks(p.x, p.z, stage.time.value + dt);
      city.animateTraffic(p.x, p.z, dt, player);
      lowerHorizon();
      // Behind a curtain trees are grown many groves a frame; in view, a few, so that moving stays smooth.
      trees.update(p, dt > 0 ? (hurry ? 80 : 6) : 400);
      far.update(p.x, p.z, p.y);
      if (frames % 300 === 0) dataSf.forget(p.x, p.z, 9000);
      lamps.update(camera, stage.size.y);
      landmarks.update(dt);
      houses.update(p, hurry ? 8 : 2);
      cover.upload(performance.now() / 1000, dt > 0 ? 1 : 0);
      frames++;
    },
    /** City Drive's ground under the wheels, lifted onto the sea world: metres above the sea. */
    surfaceAt(x, z) {
      const y = city.surfaceAt(x, z);
      return y === undefined ? undefined : y + datum;
    },
    dispose() {
      city.dispose();
    },
  };
}

/** A street tree's size from the trunk's width in the inventory, such as "12-18" inches. */
function treeSize(range) {
  const inches = Number(String(range ?? '').match(/\d+/)?.[0] ?? 6);
  return Math.min(1.25, 0.5 + inches / 30);
}

/**
 * Which kind of tree grows in a wood: cypress and eucalyptus by the ocean and in the Presidio, eucalyptus on Mount Sutro,
 * and mostly broad trees elsewhere. A small patch of canopy (`single`) is usually a street or garden tree.
 */
function woodsKind() {
  const at = ([lo, la]) => projection.scene(projection.eastNorth([lo, la]));
  const [west] = at([-122.4765, 37.77]), [, presidioSouth] = at([-122.45, 37.787]), [presidioEast] = at([-122.447, 37.8]);
  const sutro = at([-122.4575, 37.758]);
  return (x, z, r, single = false) => {
    if (single) return r < 0.8 ? ROUND : r < 0.9 ? EUCALYPTUS : CYPRESS;
    if (Math.hypot(x - sutro[0], z - sutro[1]) < 700) return r < 0.85 ? EUCALYPTUS : ROUND;
    if (x < west || (z < presidioSouth && x < presidioEast)) return r < 0.5 ? CYPRESS : r < 0.85 ? EUCALYPTUS : ROUND;
    return r < 0.7 ? ROUND : r < 0.85 ? EUCALYPTUS : CYPRESS;
  };
}
