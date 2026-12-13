import { geometryObject } from './arch/building-base.mjs';
import { facetedBox, mergeMeshes, transformMesh } from './characters/mesh.mjs';
import { venueWorld, worldCommands } from './world.mjs';

export const ps2Sunset = {
  capture: { size: [480, 270], shadows: false, ambientOcclusion: false },
  lighting: { skyIntensity: 0.91, sunIntensity: 1.34, viewTransform: 'standard',
    haze: { color: [0.66, 0.32, 0.23], density: 0.0028 } },
  world: { sky: false, sun: true, timezone: 'America/Los_Angeles', datetime: '2026-09-18T18:08:00-07:00' },
};

export function ps2WorldCommands(origin, { elevationM, haze = true, background = [0.66, 0.32, 0.23] } = {}) {
  return [...worldCommands(venueWorld({ origin, world: { ...ps2Sunset.world, elevationM } }), {
    ...ps2Sunset.lighting, haze: haze ? ps2Sunset.lighting.haze : undefined, environment: { mode: 'off' },
  }), `view bgcolor ${background.join(' ')}`];
}

export function ps2Matte(mesh) {
  if (!mesh.geometry || ['curve', 'points'].includes(mesh.geometry.primitive)
    || mesh.material?.startsWith('ps2-') || mesh.transmission || mesh.emission) return mesh;
  return { ...mesh, material: undefined, roofMaterial: undefined, roughness: 1, metalness: 0,
    surfaceSpecular: [0, 0, 0], shininess: 0 };
}

export function sunsetSky(point, yawDeg, { depth = 280, width = 1000,
  colors = ['#f8bc7f', '#f09c6a', '#e77c66', '#ce6071', '#a64c73', '#774271'] } = {}) {
  const bottom = -55, band = 26;
  const positions = [];
  const rgb = [];
  const indices = [];
  for (let i = 0; i < colors.length; i++) {
    const y = bottom + (i === 0 ? 0 : band * (i + 2));
    for (const x of [-width / 2, width / 2]) {
      positions.push(x, y, -depth);
      rgb.push(...[1, 3, 5].map(k => (parseInt(colors[i].slice(k, k + 2), 16) / 255) ** 2.2));
    }
    if (i) {
      const n = i * 2;
      indices.push(n - 2, n - 1, n + 1, n - 2, n + 1, n);
    }
  }
  return { ...geometryObject('sunset', transformMesh({ primitive: 'mesh', positions, indices, colors: rgb },
    { translate: point(0, 0, 0), rotate: [0, yawDeg, 0] }), '#ffffff'),
    surfaceSpecular: [0, 0, 0], shininess: 0 };
}

export function paletteMeshes(prefix, point, yawDeg) {
  const groups = new Map();
  const add = (name, color, geometry) => {
    if (!groups.has(name)) groups.set(name, { color, parts: [] });
    groups.get(name).parts.push(geometry);
  };
  return {
    add,
    box(name, color, position, size, { rotate = [0, 0, 0], chamfer = 0 } = {}) {
      add(name, color, transformMesh(facetedBox(...size, { chamfer }), { translate: position, rotate }));
    },
    finish() {
      return [...groups].map(([name, { color, parts }]) => ({
        ...geometryObject(`${prefix}--${name}`, transformMesh(mergeMeshes(parts),
          { translate: point(0, 0, 0), rotate: [0, yawDeg, 0] }), color),
        roughness: 1, surfaceSpecular: [0, 0, 0], shininess: 0,
      }));
    },
  };
}
