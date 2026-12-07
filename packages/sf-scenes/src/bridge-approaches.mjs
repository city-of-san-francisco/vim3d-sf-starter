import { localProjection } from './geometry.mjs';
import { geometryBounds } from './meshes.mjs';
import { groundTopM } from './surface.mjs';

export function bridgeApproaches(origin, bridge, { landings, color }) {
  const { sections } = bridge.definition.props.find(prop => prop.name === 'options').default;
  const projection = localProjection(origin);
  const project = coordinate => projection.scene(projection.eastNorth(coordinate));
  return landings.map(({ section, endpoint, lengthM }) => {
    const { start, end, deck } = sections.find(({ id }) => id === section);
    const [x, z] = project(endpoint === 'start' ? start : end);
    const [outerX, outerZ] = project(endpoint === 'start' ? end : start);
    const length = Math.hypot(x - outerX, z - outerZ);
    const east = (x - outerX) / length, south = (z - outerZ) / length;
    const corner = (at, across) => [x + at * east - across * south, z + at * south + across * east];
    const half = deck.widthM / 2;
    const geometry = {
      primitive: 'extrude',
      footprint: [corner(-deck.depthM, -half), corner(lengthM, -half),
        corner(lengthM, half), corner(-deck.depthM, half)],
      height: deck.heightM - groundTopM,
      base: groundTopM,
    };
    const boundsMeters = geometryBounds(geometry);
    const [cx, centerY, cz] = boundsMeters.min.map((min, i) => (min + boundsMeters.max[i]) / 2);
    return { name: `${section}--island-abutment`, geometry, boundsMeters, center: [cx, cz], centerY, color };
  });
}
