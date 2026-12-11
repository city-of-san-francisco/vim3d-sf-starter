import { Heightfield } from '@vim3d/core';
import { readTerrarium } from '@vim3d/tiles';
import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, PlaneGeometry,
  RedFormat, Vector4,
} from 'three';
import { cityDriveBounds, cityDriveHorizon, cityDriveOrigin } from './city-drive-config.mjs';
import { driveTileSize } from './city-drive-tiles.mjs';
import { terrariumUrl } from './dem.mjs';

const [lon, lat] = cityDriveOrigin;
const origin = { lon, lat, elevation: 0 };
const waterColor = new Color('#4d8589');
const lowland = new Color('#a89972');
const hills = new Color('#74805f');

export async function readCityDriveHorizon(signal, config = cityDriveHorizon, readElevation = readTerrarium) {
  const { extent, zoom, spacing } = config;
  const common = { url: terrariumUrl, origin };
  const [coarse, reference] = await Promise.all([
    readElevation({ ...common, sceneBounds: [-extent, -extent, extent, extent], zoom, spacing }, { signal }),
    readElevation({ ...common, sceneBounds: [-1, -1, 1, 1], zoom: 14, spacing: 2, maxTiles: 8 }, { signal }),
  ]);
  const sea = -reference.datum;
  const field = new Heightfield({ ...coarse.grid,
    heights: coarse.grid.heights.map(y => Math.max(0, y + coarse.datum) + sea) });
  return { field, sea };
}

function createLocalCoverage(bounds) {
  const [west, south, east, north] = bounds;
  const col = Math.floor(west / driveTileSize), row = Math.floor(south / driveTileSize);
  const width = Math.ceil(east / driveTileSize) - col, height = Math.ceil(north / driveTileSize) - row;
  const coverage = new DataTexture(new Uint8Array(width * height), width, height, RedFormat);
  coverage.needsUpdate = true;
  const localBounds = new Vector4(...bounds);
  const localGrid = new Vector4(col, row, width, height);

  return {
    material(options) {
      const material = new MeshLambertMaterial(options);
      // A complete street cell hides coarse geometry, even if its surveyed ground is lower.
      material.onBeforeCompile = shader => {
        shader.uniforms.localCoverage = { value: coverage };
        shader.uniforms.localBounds = { value: localBounds };
        shader.uniforms.localGrid = { value: localGrid };
        shader.vertexShader = `varying vec2 horizonXZ;\n${shader.vertexShader}`.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nhorizonXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
        shader.fragmentShader = `
          uniform sampler2D localCoverage;
          uniform vec4 localBounds;
          uniform vec4 localGrid;
          varying vec2 horizonXZ;
          ${shader.fragmentShader}
        `.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (all(greaterThanEqual(horizonXZ, localBounds.xy)) && all(lessThan(horizonXZ, localBounds.zw))) {
            vec2 cell = floor(horizonXZ / ${driveTileSize.toFixed(1)}) - localGrid.xy;
            if (texture2D(localCoverage, (cell + 0.5) / localGrid.zw).r > 0.5) discard;
          }
        `);
      };
      return material;
    },
    set(key, present) {
      const [x, z] = key.split('/').map(Number);
      coverage.image.data[(z - row) * width + x - col] = present ? 255 : 0;
      coverage.needsUpdate = true;
    },
    dispose() { coverage.dispose(); },
  };
}

function terrainGeometry(field, sea) {
  const { positions, indices, normals } = field.mesh();
  const colors = new Float32Array(positions.length);
  const color = new Color();
  for (let i = 0; i < positions.length; i += 3) {
    const elevation = positions[i + 1] - sea;
    (elevation <= 0.15 ? waterColor : color.copy(lowland).lerp(hills, Math.min(1, elevation / 120))).toArray(colors, i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function createCityDriveHorizon(scene, { flat, onChange, onError, config = cityDriveHorizon,
  load = readCityDriveHorizon } = {}) {
  const group = new Group();
  group.name = 'city-drive-horizon';
  group.userData.vim3dHelper = true;
  const local = createLocalCoverage(cityDriveBounds);
  const span = 2 * (config.cameraFar + config.extent);
  const water = new Mesh(new PlaneGeometry(span, span).rotateX(-Math.PI / 2), local.material({ color: waterColor }));
  water.name = 'bay-water';
  group.add(water);
  scene.add(group);
  const controller = new AbortController();
  let field, sea = 0;
  if (!flat) {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
    load(signal, config).then(result => {
      signal.throwIfAborted();
      ({ field, sea } = result);
      water.position.y = sea - 0.5;
      const terrain = new Mesh(terrainGeometry(field, sea), local.material({ vertexColors: true, flatShading: true }));
      terrain.name = 'horizon-terrain';
      group.add(terrain);
      onChange?.();
    }).catch(error => {
      if (!controller.signal.aborted) onError?.(new Error(`Horizon terrain unavailable: ${error.message}`));
    });
  }
  return {
    heightAt: (x, z) => field?.sampleHeight(x, z),
    seaLevel: () => sea,
    setLocalTile: local.set,
    dispose() {
      controller.abort();
      group.removeFromParent();
      for (const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      local.dispose();
    },
  };
}
