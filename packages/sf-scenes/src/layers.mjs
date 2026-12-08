import { clipRing, extent, scanline } from './geometry.mjs';
import { buildingStyle } from './building-style.mjs';
import { landmarkLod, landmarkModels, matchesLandmarkFootprint } from './landmarks.mjs';
import { mergedGeometry } from './landmark-shapes.mjs';
import { groundMeshName, layerMeshNamer } from './mesh-names.mjs';
import { clippedSurfaceMesh, footprintWalls, geometryBounds, openRing, ringArea, surfaceMesh } from './meshes.mjs';
import { groundTopM, parkTopM, roadTopM } from './surface.mjs';
import { streetSurfaces, surfaceFootprint, uncoveredSurface } from './street-surfaces.mjs';
import { buildPolygonTwilightWindows } from './twilight-windows.mjs';
import { victorianParts } from './victorian.mjs';

function polygons({ type, coordinates }) {
  if (type === 'Polygon') return [coordinates];
  if (type === 'MultiPolygon') return coordinates;
  throw new Error(`Expected polygons, received ${type}`);
}

function pointInRings(rings, [x, y]) {
  return scanline(rings, y).some(([left, right]) => left <= x && x <= right);
}

function overlapsLandmark(rings, center, landmark) {
  const [l, b, r, t] = extent(rings[0]);
  const [ll, lb, lr, lt] = landmark.bounds;
  if (r < ll || l > lr || t < lb || b > lt) return false;
  return pointInRings(landmark.rings, center)
    || rings[0].some(pt => pointInRings(landmark.rings, pt))
    || landmark.rings[0].some(pt => pointInRings(rings, pt));
}

export function buildLayers(config, projection, bounds, layers, materials = {}, landmarkVariants, { ground = true, groundElevationM = groundTopM, excludeLandmarks = [], landmarksOnly = false } = {}) {
  const meshes = [];
  const landmarks = [];
  const models = Object.entries(config.landmarks ?? {}).map(([id, { lod }]) => {
    landmarkLod(id, lod);
    return { id, lod, ...landmarkModels[id] };
  });
  const excluded = excludeLandmarks.map(id => landmarkModels[id]);

  function mesh(name, geometry, center, centerY, color, feature, material, roofMaterial, tint = false) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Invalid color for ${name}`);
    for (const key of [material, roofMaterial]) {
      if (key && !Object.hasOwn(materials, key)) throw new Error(`Unknown material: ${key}`);
    }
    const mesh = { name, geometry, color, material, roofMaterial, tint, feature };
    if (center) return { ...mesh, center: projection.scene(center), centerY };
    const boundsMeters = geometryBounds(geometry);
    const [x, y, z] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
    return { ...mesh, center: [x, z], centerY: y, boundsMeters };
  }
  const add = (...args) => meshes.push(mesh(...args));

  function footprint(polygon) {
    const rings = polygon.map(ring => openRing(ring.map(projection.eastNorth)));
    const clippedOuter = clipRing(rings[0], bounds);
    if (Math.abs(ringArea(clippedOuter)) <= 1e-9) return;
    const [left, bottom, right, top] = extent(rings[0]);
    return { rings, clippedOuter, center: [(left + right) / 2, (bottom + top) / 2] };
  }

  const builders = {
    landmarks(layer, entries) {
      for (const { geometry, label, id } of entries) {
        for (const polygon of polygons(geometry)) {
          const rings = polygon.map(ring => openRing(ring.map(projection.eastNorth)));
          landmarks.push({
            label, color: layer.color, buildingIds: layer.buildingIdsByProperty?.[id] ?? [],
            rings, bounds: extent(rings[0]),
          });
        }
      }
    },
    buildings(layer, entries, source) {
      const meshName = layerMeshNamer(layer);
      const projectZone = ([west, south, east, north]) => extent([
        projection.eastNorth([west, south]),
        projection.eastNorth([east, north]),
      ]);
      const excludeBoxes = (layer.excludeZones ?? []).map(projectZone);
      const colorZones = (layer.colorZones ?? []).map(zone => ({ ...zone, box: projectZone(zone.bbox) }));
      const inBox = ([x, y], [minX, minY, maxX, maxY]) => x >= minX && x <= maxX && y >= minY && y <= maxY;
      let detailed = 0;
      for (const { geometry, properties, id, feature } of entries) {
        const measured = Number(properties[source.height]);
        const height = (Number.isFinite(measured) && measured > 0 ? measured : layer.fallbackHeightM)
          * config.heightScale;
        const parts = polygons(geometry);
        for (const [i, polygon] of parts.entries()) {
          const polygonInfo = footprint(polygon);
          if (!polygonInfo) continue;
          const { center, rings } = polygonInfo;
          if (excludeBoxes.some(box => inBox(center, box))) continue;
          const matches = model => matchesLandmarkFootprint(model, id, rings, projection);
          const model = models.find(matches);
          if ((landmarksOnly && !model) || excluded.some(matches)) continue;
          const sceneRings = rings.map(ring => ring.map(projection.scene));
          const foundation = { rings: sceneRings, base: groundTopM };
          const founded = (...args) => ({ ...mesh(...args), foundation });
          if (model) {
            for (const lod of landmarkVariants ? model.lods : [model.lod]) {
              const { parts: modelParts, camera } = model.build({
                lod, rings: sceneRings, height, base: groundTopM, heightScale: config.heightScale, projection,
              });
              const models = modelParts.map(({ suffix, geometry, color, material, roofMaterial, emission, roughness, metalness }) => ({
                ...founded(meshName({ id, landmark: model.id, part: i + 1, count: parts.length, suffix }),
                  geometry, undefined, undefined, color, feature, material, roofMaterial, true),
                ...(emission && { emission }),
                ...(roughness !== undefined && { roughness }),
                ...(metalness !== undefined && { metalness }),
              }));
              if (lod === model.lod) meshes.push(...models);
              if (landmarkVariants) {
                const key = `${model.id}/${lod}`;
                if (!landmarkVariants.has(key)) landmarkVariants.set(key, { camera, meshes: [] });
                landmarkVariants.get(key).meshes.push(...models);
              }
            }
            continue;
          }
          const landmark = layer.approximateLandmarks?.[id] ?? landmarks.find(({ buildingIds }) => buildingIds.includes(id))
            ?? landmarks.find(entry => overlapsLandmark(rings, center, entry));
          const zone = !landmark ? colorZones.find(({ box }) => inBox(center, box)) : undefined;
          const styled = buildingStyle({ id, height, style: layer.style, landmark });
          const material = zone?.material ?? styled.material;
          const roofMaterial = zone?.roofMaterial ?? styled.roofMaterial;
          const color = landmark?.color ?? zone?.color ?? layer.color;
          const tint = Boolean(landmark || zone?.tint);
          const name = suffix => meshName({ id, landmark: landmark?.label, part: i + 1, count: parts.length, suffix });
          if (layer.proceduralStyle === 'victorian' && !landmark && sceneRings.length === 1
            && detailed < (layer.victorian?.maxDetails ?? Infinity)) {
            const parts = victorianParts({ id, ring: sceneRings[0], height, base: groundTopM,
              streets: layer.streetSegments ?? [], options: layer.victorian ?? {} });
            if (parts.length) {
              // Seated at the sidewalk along its street front; a plinth fills the drop behind it on a slope.
              const { frontage, plinthFootprint } = parts.find(part => part.frontage);
              const seated = { ...foundation, frontage, plinth: { name: name('foundation'),
                color: layer.victorian?.plinthColor ?? '#8e8a83', tint: false, footprint: plinthFootprint } };
              for (const { suffix, geometry, color } of parts) {
                meshes.push({ ...mesh(name(suffix), geometry, undefined, undefined, color, feature), foundation: seated });
              }
              detailed++;
              continue;
            }
          }
          const centerY = groundTopM + height / 2;
          if (sceneRings.length === 1) {
            meshes.push(founded(name('facade'), { primitive: 'extrude', footprint: sceneRings[0], height, base: groundTopM },
              center, centerY, color, feature, material, roofMaterial, tint));
          } else {
            meshes.push(
              founded(name('facade'), footprintWalls(sceneRings, groundTopM, height), center, centerY,
                color, feature, material, undefined, tint),
              founded(name('roof-1'), surfaceMesh(sceneRings, groundTopM + height), center, groundTopM + height,
                color, feature, roofMaterial, undefined, tint),
            );
          }
          if (layer.twilightWindows) {
            const winOpts = layer.twilightWindows === true ? {} : layer.twilightWindows;
            for (const part of buildPolygonTwilightWindows({ id, ring: sceneRings[0], base: groundTopM, height, ...winOpts })) {
              meshes.push({
                ...founded(name(part.suffix), part.geometry, undefined, undefined, part.color, feature, undefined, undefined, true),
                emission: part.emission,
                ...(part.roughness !== undefined && { roughness: part.roughness }),
              });
            }
          }
        }
      }
    },
    streets(layer, entries, source) {
      const meshName = layerMeshNamer(layer);
      const covered = [];
      for (const entry of entries) {
        const { id, label, feature } = entry;
        for (const { ring, center, ...part } of streetSurfaces(entry, source, layer, projection, bounds)) {
          const polygons = layer.resolveOverlaps ? uncoveredSurface(ring, covered) : [[ring]];
          if (layer.resolveOverlaps) covered.push(surfaceFootprint(ring));
          if (!polygons.length) continue;
          const pieces = polygons.map(polygon => surfaceMesh(polygon, roadTopM));
          add(meshName({ id, label, ...part }), pieces.length === 1 ? pieces[0] : mergedGeometry(pieces),
            center, roadTopM, layer.color, feature, layer.material);
        }
      }
    },
    parks(layer, entries) {
      const meshName = layerMeshNamer(layer);
      const sceneBounds = extent([[bounds[0], bounds[1]], [bounds[2], bounds[3]]].map(projection.scene));
      for (const { geometry, label, id, feature } of entries) {
        const parts = polygons(geometry);
        for (const [i, polygon] of parts.entries()) {
          const polygonInfo = footprint(polygon);
          if (!polygonInfo) continue;
          const { rings, clippedOuter } = polygonInfo;
          const geometry = clippedSurfaceMesh(rings.map(ring => ring.map(projection.scene)), parkTopM, sceneBounds);
          if (!geometry) continue;
          const [left, bottom, right, top] = extent(clippedOuter);
          const center = [(left + right) / 2, (bottom + top) / 2];
          const name = meshName({ id, label, part: i + 1, count: parts.length });
          meshes.push({ ...mesh(name, geometry, center, parkTopM, layer.color, feature, layer.material),
            ...(layer.projectTerrain && { projectTerrain: true }) });
        }
      }
    },
  };

  const [west, south, east, north] = bounds;
  const corners = [[west, south], [east, south], [east, north], [west, north]];
  if (ground) add(groundMeshName, surfaceMesh([corners.map(projection.scene)], groundElevationM),
    [(west + east) / 2, (south + north) / 2], groundElevationM, config.groundColor, undefined, config.groundMaterial);
  for (const { layer } of layers) {
    if (!Object.hasOwn(builders, layer.kind)) throw new Error(`Unknown layer: ${layer.kind}`);
  }
  for (const [kind, build] of Object.entries(builders)) {
    for (const { layer, source, features } of layers.filter(entry => entry.layer.kind === kind)) {
      const entries = features.flatMap(({ geometry, properties }, index) => {
        const id = String(properties[source.id]);
        if (!geometry || (layer.includeIds && !layer.includeIds.includes(id))) return [];
        return [{ id, geometry, properties, label: properties[source.name], feature: { source: layer.source, index } }];
      });
      build(layer, entries, source);
    }
  }
  return meshes;
}
