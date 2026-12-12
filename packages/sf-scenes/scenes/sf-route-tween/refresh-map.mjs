import { writeFile } from 'node:fs/promises';
import { createDemLoader } from '../../src/dem.mjs';
import { bounds, origin, project } from './map-config.mjs';

const [w, s, e, n] = bounds;
const polygon = `POLYGON ((${w} ${s}, ${e} ${s}, ${e} ${n}, ${w} ${n}, ${w} ${s}))`;
const inside = geometry => `intersects(${geometry}, '${polygon}')`;

async function features(dataset, select, where, order) {
  const rows = [];
  for (let offset = 0; ; offset += 1500) {
    const url = new URL(`https://data.sf.gov/resource/${dataset}.geojson`);
    url.search = new URLSearchParams({ $select: select, $where: where, $order: order, $limit: 1500, $offset: offset });
    const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error(`${dataset}: HTTP ${response.status} ${await response.text()}`);
    const page = (await response.json()).features;
    rows.push(...page);
    if (page.length < 1500) return rows;
  }
}

const [streetRows, buildingRows, dem] = await Promise.all([
  features('3psu-pn9h', 'line,streetname,oneway,layer,classcode,f_node_cnn,t_node_cnn',
    `active=true AND layer in ('STREETS','STREETS_PEDESTRI','UPROW') AND ${inside('line')}`, 'cnn'),
  features('ynuv-fyni', 'shape,hgt_median_m',
    `hgt_median_m::number >= 10 AND ${inside('shape')}`, 'sf16_bldgid'),
  createDemLoader()({ bbox: bounds, origin, zoom: 15, spacingM: 20 }),
]);

const metres = coordinate => project(coordinate).map(value => Math.round(value * 10) / 10);
const streets = streetRows.flatMap(({ geometry, properties: p }) => {
  if (!geometry || geometry.type !== 'LineString') return [];
  const from = Number(p.f_node_cnn), to = Number(p.t_node_cnn);
  const direction = p.layer === 'STREETS' && from && to && Number(p.classcode) > 0 ? p.oneway : '-';
  return [[p.streetname, from, to, direction, Number(p.classcode), geometry.coordinates.map(metres)]];
});
const buildings = buildingRows.flatMap(({ geometry, properties }) =>
  (geometry?.type === 'MultiPolygon' ? geometry.coordinates : geometry ? [geometry.coordinates] : [])
    .map(([outer]) => [Math.round(Number(properties.hgt_median_m)), outer.slice(0, -1).map(metres)])
    .filter(([, outer]) => outer.length >= 3));
const terrain = { ...dem.grid, heights: dem.grid.heights.map(value => Math.round((value + dem.datumM) * 10) / 10) };
const map = `{"terrain":${JSON.stringify(terrain)},\n"streets":[\n${streets.map(row => JSON.stringify(row)).join(',\n')}\n],\n"buildings":[\n${buildings.map(row => JSON.stringify(row)).join(',\n')}\n]}\n`;
await writeFile(new URL('./map.json', import.meta.url), map);
console.log(`Saved ${streets.length} street segments, ${buildings.length} building footprints and a ${terrain.columns}×${terrain.rows} elevation grid.`);
