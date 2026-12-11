import { Heightfield } from '@vim3d/core';
import { readTerrarium } from '@vim3d/tiles';
import {
  BufferGeometry, Color, EqualStencilFunc, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, PlaneGeometry,
} from 'three';
import { cityDriveHorizon, cityDriveOrigin } from './city-drive-config.mjs';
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

function horizonMesh(geometry, options) {
  // Mask pixels covered by street ground, not world cells whose two terrain surfaces can be at different heights.
  return new Mesh(geometry, new MeshLambertMaterial({
    ...options, stencilWrite: true, stencilWriteMask: 0, stencilFunc: EqualStencilFunc, stencilRef: 0,
  }));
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
  group.renderOrder = 1;
  const span = 2 * (config.cameraFar + config.extent);
  const water = horizonMesh(new PlaneGeometry(span, span).rotateX(-Math.PI / 2), { color: waterColor });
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
      const terrain = horizonMesh(terrainGeometry(field, sea), { vertexColors: true, flatShading: true });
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
    dispose() {
      controller.abort();
      group.removeFromParent();
      for (const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
