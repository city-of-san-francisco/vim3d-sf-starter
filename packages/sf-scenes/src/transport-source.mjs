import { clipSegment } from './geometry.mjs';

const overpass = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
const mapApi = 'https://api.openstreetmap.org/api/0.6/map.json';
const motorwayRef = 'I 280';
const railwayName = 'Caltrain Peninsula Subdivision';

const selected = ({ type, tags = {} }) => type === 'way' && (
  tags.highway === 'motorway' && tags.ref === motorwayRef && tags.bridge === 'yes'
  || tags.railway === 'rail' && tags.name === railwayName && tags.usage === 'main' && !tags.tunnel);
const same = (a, b) => a.every((value, axis) => Math.abs(value - b[axis]) < 1e-9);

function clipLine(points, bbox) {
  const parts = [];
  let line;
  for (let i = 1; i < points.length; i++) {
    const segment = points[i - 1] && points[i] && clipSegment(points[i - 1], points[i], bbox);
    if (!segment) { line = undefined; continue; }
    const [a, b] = segment;
    if (same(a, b)) continue;
    if (!line || !same(line.at(-1), a)) parts.push(line = [a]);
    line.push(b);
  }
  return parts;
}

async function waysInView(bbox, fetchPage) {
  const [w, s, e, n] = bbox;
  const view = `(${s},${w},${n},${e})`;
  const url = new URL(overpass);
  url.searchParams.set('data', `[out:json][timeout:12];(way[highway=motorway][ref="${motorwayRef}"][bridge=yes]${view};`
    + `way[railway=rail][usage=main][name="${railwayName}"][!tunnel]${view};);out geom;`);
  const request = input => fetchPage(input, { signal: AbortSignal.timeout(15000) });
  let preferred;
  try {
    preferred = await request(url);
  } catch (error) {
    if (!(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
  }
  if (preferred?.ok) {
    const { elements, remark } = await preferred.json();
    if (Array.isArray(elements) && elements.length && !remark) return elements.filter(selected);
  } else {
    await preferred?.body?.cancel();
  }

  const fallback = new URL(mapApi);
  fallback.searchParams.set('bbox', bbox.join(','));
  const response = await request(fallback);
  if (!response.ok) throw new Error(`OpenStreetMap transport: HTTP ${response.status}`);
  const { elements } = await response.json();
  if (!Array.isArray(elements)) throw new Error('Invalid OpenStreetMap map response');
  const nodes = new Map(elements.filter(item => item.type === 'node').map(item => [item.id, item]));
  return elements.filter(selected).map(way => ({ ...way, geometry: way.nodes.map(id => nodes.get(id)) }));
}

export async function loadTransport(bbox, fetchPage = globalThis.fetch) {
  const ways = await waysInView(bbox, fetchPage);
  const features = ways.flatMap(({ id, geometry, tags }) => {
    const points = (geometry ?? []).map(point => point && [point.lon, point.lat]);
    return clipLine(points, bbox).map((coordinates, i) => ({
      type: 'Feature', id: `${id}-${i + 1}`, properties: tags, geometry: { type: 'LineString', coordinates },
    }));
  });
  return { type: 'FeatureCollection', features };
}
