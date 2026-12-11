import { localProjection } from './geometry.mjs';
import { geometryBounds } from './meshes.mjs';

function prism(mesh, first, last) {
  const base = mesh.positions.length / 3;
  mesh.positions.push(...first.flat(), ...last.flat());
  const faces = [0, 3, 2, 1, 4, 5, 6, 7, 0, 1, 5, 4, 1, 2, 6, 5, 2, 3, 7, 6, 3, 0, 4, 7];
  for (let i = 0; i < faces.length; i += 4) {
    const [a, b, c, d] = faces.slice(i, i + 4).map(index => index + base);
    mesh.indices.push(a, b, c, a, c, d);
  }
}

export function bridgeModel(origin, { sections, structureColor, deckColor, cableWidthM, hangerWidthM, hangerSpacingM }) {
  const projection = localProjection(origin);
  const hangers = [];
  const meshes = sections.flatMap(({ id, start, end, deck, supports, road, towerLegTiers }) => {
    const [x, z] = projection.scene(projection.eastNorth(start));
    const [endX, endZ] = projection.scene(projection.eastNorth(end));
    const length = Math.hypot(endX - x, endZ - z);
    const total = supports.slice(1).reduce((sum, support) => sum + support.spanM, 0);
    if (!(length > 0 && total > 0 && hangerSpacingM > 0)
      || supports.slice(1).some(({ spanM }) => !(spanM > 0))) {
      throw new Error(`Bridge section ${id} needs distinct anchors and positive spans and hanger spacing`);
    }
    const east = (endX - x) / length, south = (endZ - z) / length;
    const meshes = [];
    let station = 0;
    const anchors = supports.map((support, i) => {
      if (i) station += support.spanM * length / total;
      return { ...support, station, offsetM: support.offsetM ?? deck.widthM / 2 };
    });

    function point(s, y, offset) {
      return [x + s * east - offset * south, y, z + s * south + offset * east];
    }
    function ring(s, low, high, left, right, lean = 0) {
      return [point(s, low, left), point(s, high, left + lean), point(s, high, right + lean), point(s, low, right)];
    }
    function box(mesh, from, to, low, high, left, right) {
      prism(mesh, ring(from, low, high, left, right), ring(to, low, high, left, right));
    }
    function part(name, color, build) {
      const geometry = { primitive: 'mesh', positions: [], indices: [] };
      build(geometry);
      if (!geometry.positions.length) return;
      const boundsMeters = geometryBounds(geometry);
      const [cx, centerY, cz] = boundsMeters.min.map((min, axis) => (min + boundsMeters.max[axis]) / 2);
      meshes.push({ name: `${id}--${name}`, color, geometry, boundsMeters, center: [cx, cz], centerY });
    }

    part('deck', deckColor, mesh => box(mesh, 0, length, deck.heightM - deck.depthM, deck.heightM,
      -deck.widthM / 2, deck.widthM / 2));
    if (road) {
      const y = deck.heightM;
      const edge = road.lanesPerSide * road.laneWidthM;
      part('road', '#464344', mesh => box(mesh, 0, length, y, y + 0.05, -edge, edge));
      part('road-center', '#e0b34b', mesh => {
        for (const side of [-1, 1]) box(mesh, 0, length, y + 0.05, y + 0.058, side * 0.16 - 0.06, side * 0.16 + 0.06);
      });
      part('road-lines', '#e6dfcc', mesh => {
        for (const side of [-1, 1]) {
          const line = (from, to, offset) => box(mesh, from, to, y + 0.05, y + 0.058, offset - 0.055, offset + 0.055);
          line(0, length, side * (edge - 0.16));
          for (let lane = 1; lane < road.lanesPerSide; lane++) {
            for (let s = 0; s < length; s += 12) line(s, Math.min(s + 3, length), side * lane * road.laneWidthM);
          }
        }
      });
      part('walkways', '#a79587', mesh => {
        for (const side of [-1, 1]) {
          const bounds = [side * edge, side * (deck.widthM / 2)].sort((a, b) => a - b);
          box(mesh, 0, length, y, y + 0.24, ...bounds);
        }
      });
      part('railings', structureColor, mesh => {
        for (const side of [-1, 1]) {
          const offset = side * (deck.widthM / 2 - 0.16);
          for (const h of [0.58, 1.17]) box(mesh, 0, length, y + h, y + h + 0.10, offset - 0.08, offset + 0.08);
          for (let s = 1; s < length; s += 2) {
            box(mesh, s - 0.065, s + 0.065, y + 0.24, y + 1.19, offset - 0.055, offset + 0.055);
          }
        }
      });
    }
    for (const [index, anchor] of anchors.entries()) {
      const { station, offsetM, tower } = anchor;
      if (tower) part(`support-${index + 1}`, structureColor, mesh => {
        const { depthM, widthM, heightM, crossbarsM } = tower;
        for (const offset of crossbarsM ? [-offsetM, offsetM] : [0]) {
          let bottomM = 0;
          for (const { topM, widthM: legWidthM, depthM: legDepthM } of towerLegTiers ?? [{ topM: heightM, widthM, depthM }]) {
            box(mesh, station - legDepthM / 2, station + legDepthM / 2,
              bottomM, topM, offset - legWidthM / 2, offset + legWidthM / 2);
            bottomM = topM;
          }
        }
        for (const y of crossbarsM ?? []) {
          box(mesh, station - depthM / 2, station + depthM / 2,
            y - widthM / 2, y + widthM / 2, -offsetM, offsetM);
        }
      });
      if (!index) continue;
      const previous = anchors[index - 1];
      const count = Math.ceil(anchor.spanM / hangerSpacingM);
      const halfCable = cableWidthM / 2, halfHanger = hangerWidthM / 2;
      const samples = Array.from({ length: count + 1 }, (_, i) => {
        const t = i / count;
        return {
          at: previous.station + (station - previous.station) * t,
          y: previous.cableM + (anchor.cableM - previous.cableM) * t - 4 * anchor.sagM * t * (1 - t),
          offset: previous.offsetM + (offsetM - previous.offsetM) * t,
        };
      });
      part(`cables-${index}`, structureColor, mesh => {
        for (const side of [-1, 1]) {
          const rings = samples.map(({ at, y, offset }) => ring(at, y - halfCable, y + halfCable,
            side * offset - halfCable, side * offset + halfCable));
          for (let i = 1; i < rings.length; i++) prism(mesh, rings[i - 1], rings[i]);
        }
      });
      part(`hangers-${index}`, structureColor, mesh => {
        for (const { at, y, offset } of samples.slice(1, -1)) {
          if (y <= deck.heightM) continue;
          for (const side of [-1, 1]) {
            const deckOffset = side * (deck.widthM / 2 - halfHanger);
            const left = deckOffset - halfHanger, right = deckOffset + halfHanger;
            const lean = side * offset - deckOffset;
            prism(mesh, ring(at - halfHanger, deck.heightM, y, left, right, lean),
              ring(at + halfHanger, deck.heightM, y, left, right, lean));
            hangers.push({
              section: id, side, progress: at / length,
              from: point(at, deck.heightM, deckOffset + side * halfHanger),
              to: point(at, y, side * offset + side * halfHanger),
              outward: [-south * side, 0, east * side],
            });
          }
        }
      });
    }
    return meshes;
  });
  return { meshes, hangers };
}
