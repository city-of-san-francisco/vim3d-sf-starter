import { shiftMesh } from './foundation.mjs';
import { groundSampler } from './ground-sampler.mjs';
import { buildLayers } from './layers.mjs';
import { buildTrees } from './map-features.mjs';
import { gardenBounds, railroadGarden } from './pennsylvania-garden.mjs';
import { groundTopM, roadTopM } from './surface.mjs';
import { placeTerrainLayers } from './terrain-preview.mjs';
import { buildTracks, buildViaduct } from './transport-geometry.mjs';
import { loadTransport } from './transport-source.mjs';

export const pennsylvania = {
  origin: [-122.394108642, 37.764782378],
  bbox: [-122.39565, 37.76340, -122.39195, 37.76682],
  terrain: { zoom: 15, spacingM: 3 },
  groundColor: '#77745c',
  heightScale: 1,
};

function railwayCut(dem, tracks) {
  const { grid } = dem;
  const heights = Float32Array.from(grid.heights, (height, i) => {
    const x = grid.origin[0] + i % grid.columns * grid.spacing[0];
    const z = grid.origin[1] + Math.floor(i / grid.columns) * grid.spacing[1];
    let cut = 0;
    for (const track of tracks) {
      const { distance, station } = track.path.nearest([x, z]);
      if (distance >= 8) continue;
      const railbed = track.elevation(station, x, z) - 0.3;
      const t = Math.min(1, (8 - distance) / 4);
      cut = Math.max(cut, (height - railbed) * t * t * (3 - 2 * t));
    }
    return height - cut;
  });
  const cutGrid = { ...grid, heights };
  return { ...dem, ground: groundSampler(cutGrid), grid: cutGrid };
}

export async function pennsylvaniaMeshes(config, frame, { layer, terrain, offline, fetchPage }) {
  const [buildings, streets, trees, transport] = await Promise.all([
    layer('building-footprints', 'buildings', { color: '#9b9986', fallbackHeightM: 7.5 }),
    layer('street-centerlines', 'streets', { color: '#515053', widthM: 9, classWidthsM: { 4: 12, 5: 9, 6: 5 } },
      { where: "classcode != '0' AND layer = 'STREETS'" }),
    layer('street-trees', 'trees', {}, { bbox: gardenBounds }),
    offline ? { features: [] } : loadTransport(config.bbox, fetchPage),
  ]);
  const { projection, bounds } = frame;
  const project = coordinate => projection.scene(projection.eastNorth(coordinate));
  const flatHeight = () => groundTopM;
  const tracks = buildTracks(transport, project, flatHeight, terrain ? { grade: [-3.75, -3.35] } : {});
  const corridor = terrain && railwayCut(terrain, tracks);
  const viaduct = buildViaduct(transport, tracks, project, corridor?.ground.sampleHeight ?? flatHeight, { width: 13.4 });
  const base = [
    ...buildLayers(config, projection, bounds, [buildings, streets]),
    ...buildTrees(trees, { ...frame, origin: config.origin }, { colors: ['#486841', '#597743', '#63734c'] }),
  ];
  const placed = corridor ? placeTerrainLayers(corridor, [{ meshes: base }]).layers[0].meshes : base;
  const city = placed.map(mesh => {
    if (!mesh.name.startsWith('street-')) return mesh;
    return corridor ? { ...mesh, geometryOffsetY: -0.94 } : shiftMesh(mesh, groundTopM + 0.06 - roadTopM);
  });
  return [...city, ...railroadGarden(corridor?.ground), ...viaduct, ...tracks.flatMap(track => track.meshes)];
}
