import { BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { driveTileKey } from './city-drive-tiles.mjs';
import { streetRandom } from './drive-road-network.mjs';
import { extent, scanline } from './geometry.mjs';

export function driveLampPlacements({ key, roads, buildings, heightAt }, seed) {
  const footprints = buildings.map(rings => ({ rings, bounds: extent(rings[0]) }));
  const lamps = [];
  for (const { points, id } of roads) {
    const rng = streetRandom(seed, `${key}:${id}:${points[0].join(',')}`);
    const segments = [];
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1];
      const dx = points[i][0] - x, dz = points[i][1] - z, span = Math.hypot(dx, dz);
      if (span < 0.01) continue;
      segments.push({ x, z, c: dx / span, s: dz / span, start: length });
      length += span;
    }
    let segment = 0, side = rng() < 0.5 ? 1 : -1;
    for (let distance = 11 + rng() * 12; distance <= length - 9; distance += 24 + rng() * 13) {
      while (segments[segment + 1]?.start < distance) segment++;
      const { x, z, c, s, start } = segments[segment];
      const along = distance - start;
      const px = x + c * along - side * 5.35 * s, pz = z + s * along + side * 5.35 * c;
      const yaw = Math.atan2(side * s, -side * c);
      side *= -1;
      if (driveTileKey(px, pz) !== key || lamps.some(lamp => Math.hypot(lamp.x - px, lamp.z - pz) < 10)) continue;
      if (footprints.some(({ bounds: [l, b, r, t], rings }) => px >= l && px <= r && pz >= b && pz <= t
        && scanline(rings, pz).some(([left, right]) => px >= left && px <= right))) continue;
      lamps.push({ x: px, z: pz, y: heightAt(px, pz) ?? 0, yaw, style: Math.floor(rng() * 3),
        scale: 0.92 + rng() * 0.17 });
    }
  }
  return lamps;
}

const LAMP_DAY_GLOW = 0.65, LAMP_NIGHT_GLOW = 2.4;

export function lampGlow(daylight) {
  const night = 1 - Math.min(1, Math.max(0, daylight));
  return LAMP_DAY_GLOW + (LAMP_NIGHT_GLOW - LAMP_DAY_GLOW) * night;
}

export function createDriveStreetlights() {
  const pole = new MeshStandardMaterial({ color: '#38474c', roughness: 0.9 });
  const lens = new MeshStandardMaterial({ color: '#fff2bb', emissive: '#edbf67', emissiveIntensity: LAMP_DAY_GLOW });
  return {
    setDaylight(daylight) {
      lens.emissiveIntensity = lampGlow(daylight);
    },
    add(parent, lamps) {
      const structure = [], bulbs = [];
      for (const { x, y, z, yaw, scale, style } of lamps) {
        const height = style === 1 ? 4.8 : 6.1;
        const part = (list, geometry, px, py, pz) => list.push(geometry.translate(px, py, pz).scale(scale, scale, scale)
          .rotateY(yaw).translate(x, y, z));
        const solid = (w, h, d, px, py, pz) => part(structure, new BoxGeometry(w, h, d), px, py, pz);
        const glow = (w, h, d, px, py, pz) => part(bulbs, new BoxGeometry(w, h, d), px, py, pz);
        part(structure, new CylinderGeometry(0.085, 0.14, height, 6), 0, height / 2, 0);
        part(structure, new CylinderGeometry(0.19, 0.24, 0.42, 6), 0, 0.21, 0);
        if (style === 1) {
          solid(1.12, 0.085, 0.10, 0, height - 0.30, 0);
          for (const dx of [-0.51, 0.51]) {
            solid(0.09, 0.32, 0.09, dx, height - 0.14, 0);
            glow(0.22, 0.30, 0.22, dx, height + 0.14, 0);
            solid(0.27, 0.085, 0.27, dx, height + 0.29, 0);
          }
        } else {
          const reach = style === 0 ? 0.95 : 1.36;
          solid(0.09, 0.10, reach, 0, height - 0.04, reach / 2);
          solid(0.31, 0.17, 0.56, 0, height - 0.05, reach);
          glow(0.25, 0.065, 0.45, 0, height - 0.15, reach);
        }
      }
      for (const [geometries, material, name] of [[structure, pole, 'lamp-posts'], [bulbs, lens, 'lamp-lenses']]) {
        if (!geometries.length) continue;
        const mesh = new Mesh(mergeGeometries(geometries), material);
        mesh.name = name;
        parent.add(mesh);
        for (const geometry of geometries) geometry.dispose();
      }
    },
    dispose() {
      pole.dispose();
      lens.dispose();
    },
  };
}
