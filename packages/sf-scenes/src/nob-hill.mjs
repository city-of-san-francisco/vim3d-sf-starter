import { buildLayers } from './layers.mjs';
import { footprintAt } from './landmark-footprints.mjs';
import { beauxArtsHotel, gothicFront, terracedPark } from './nob-hill-landmarks.mjs';
import { roseWindow } from './rose-window.mjs';
import { parkTopM } from './surface.mjs';
import { placeTerrainLayers } from './terrain-preview.mjs';

export const nobHill = {
  bbox: [-122.41415, 37.79072, -122.40968, 37.79325],
  origin: [-122.41217, 37.79217],
  terrain: { zoom: 15, spacingM: 3 },
  groundColor: '#787867',
  heightScale: 1,
};

const cathedralFront = [-122.41304, 37.79191];
const fairmontFront = [-122.41067, 37.79243];
const flatGround = elevation => ({
  sampleHeight: () => elevation,
  footprintBase: () => elevation,
  drapeSurface: (geometry, offset) => ({
    ...geometry, positions: geometry.positions.map((value, i) => i % 3 === 1 ? elevation + offset : value),
  }),
});

export async function nobHillMeshes(config, { projection, bounds }, { layer, terrain }) {
  const [buildings, parks, streets] = await Promise.all([
    layer('building-footprints', 'buildings', { color: '#a9a497', fallbackHeightM: 8 }),
    layer('rec-park-properties', 'parks', { color: '#527749' }),
    layer('street-centerlines', 'streets', { color: '#53535a', widthM: 9, classWidthsM: { 4: 12, 5: 9, 6: 6 } },
      { where: "classcode != '0' AND layer = 'STREETS'" }),
  ]);
  const project = coordinate => projection.scene(projection.eastNorth(coordinate));
  const ground = terrain?.ground ?? flatGround(0);
  const model = (anchor, fallbackHeight, build) => {
    const footprint = footprintAt(buildings.features, anchor, project);
    if (!footprint) return [];
    const { feature, rings } = footprint;
    const measured = Number(feature.properties[buildings.source.height]);
    const height = Number.isFinite(measured) && measured > 0 ? measured : fallbackHeight;
    const meshes = build({ rings, anchor: project(anchor), base: ground.footprintBase(rings[0]) ?? 0, height, ground });
    buildings.features = buildings.features.filter(candidate => candidate !== feature);
    return meshes;
  };
  const cathedral = model(cathedralFront, 30, options => {
    const { meshes, frame, window } = gothicFront(options);
    return [...meshes, ...roseWindow(frame, window)];
  });
  const hotel = model(fairmontFront, 35, beauxArtsHotel);
  const park = footprintAt(parks.features.filter(feature => /\bhuntington park\b/i
    .test(feature.properties[parks.source.name] ?? '')), config.origin, project);
  const base = buildLayers(config, projection, bounds, [buildings, parks, streets]);
  const context = terrain ? placeTerrainLayers(terrain, [{ meshes: base }]).layers[0].meshes
    .map(mesh => mesh.name.startsWith('street-') ? { ...mesh, geometryOffsetY: -0.92 } : mesh) : base;
  const parkGround = terrain?.ground ?? flatGround(parkTopM);
  return [...context, ...cathedral, ...hotel, ...(park ? terracedPark({ ...park, ground: parkGround }) : [])];
}
