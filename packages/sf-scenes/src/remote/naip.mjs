import { fromUrl } from 'geotiff';
import proj4 from 'proj4';
import { PNG } from 'pngjs';
import { mapFrame } from '../map-graph.mjs';

// USDA NAIP through the Planetary Computer STAC API; the items are public-domain Cloud Optimized GeoTIFFs.
export const naipSource = {
  title: 'USDA NAIP aerial imagery', publisher: 'USDA Farm Production and Conservation Business Center',
  license: 'Public domain', datasetUrl: 'https://planetarycomputer.microsoft.com/dataset/naip',
  stacSearch: 'https://planetarycomputer.microsoft.com/api/stac/v1/search',
  sasToken: 'https://planetarycomputer.microsoft.com/api/sas/v1/token/naip',
  collection: 'naip',
};

const contains = ([w, s, e, n], [west, south, east, north]) => w <= west && s <= south && e >= east && n >= north;

async function json(fetch, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`NAIP request failed: ${response.status} ${url}`);
  return response.json();
}

export async function naipItem(bbox, { fetch = globalThis.fetch, source = naipSource } = {}) {
  const url = new URL(source.stacSearch);
  url.searchParams.set('collections', source.collection);
  url.searchParams.set('bbox', bbox.join(','));
  url.searchParams.set('sortby', '-datetime');
  url.searchParams.set('limit', '20');
  const { features } = await json(fetch, url);
  const item = features.find(feature => contains(feature.bbox, bbox));
  if (!item) throw new Error(`No NAIP item covers ${bbox.join(',')}`);
  return item;
}

function utmZone(item) {
  const code = item.properties['proj:epsg'] ?? Number(String(item.properties['proj:code']).split(':')[1]);
  if (!(code > 26900 && code < 26961)) throw new Error(`Unsupported NAIP projection EPSG:${code}`);
  return `+proj=utm +zone=${code - 26900} +datum=NAD83 +units=m +no_defs`;
}

function bilinear(data, width, height, x, y, band) {
  const x0 = Math.max(0, Math.min(width - 2, Math.floor(x))), y0 = Math.max(0, Math.min(height - 2, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0));
  const at = (i, j) => data[((y0 + j) * width + x0 + i) * 3 + band];
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}

// Resamples the NAIP window under a WGS84 bbox into a north-up raster on the scene's local east/north metres.
export async function loadNaip(bbox, { origin, resolutionM = 0.6, fetch = globalThis.fetch, openTiff = fromUrl,
  source = naipSource } = {}) {
  const item = await naipItem(bbox, { fetch, source });
  const { token } = await json(fetch, source.sasToken);
  const href = item.assets.image.href;
  const image = await (await openTiff(`${href}?${token}`)).getImage();
  const [originX, originY] = image.getOrigin();
  const [resX, resY] = image.getResolution();
  const utm = proj4('EPSG:4326', utmZone(item));
  const { projection, bounds: [w, s, e, n] } = mapFrame({ origin, bbox });
  const width = Math.ceil((e - w) / resolutionM), height = Math.ceil((n - s) / resolutionM);
  const pixel = (east, north) => {
    const [x, y] = utm.forward(projection.wgs84([east, -north]));
    return [(x - originX) / resX, (y - originY) / resY];
  };
  const corners = [[w, s], [w, n], [e, s], [e, n]].map(([x, y]) => pixel(x, y));
  const window = [
    Math.max(0, Math.floor(Math.min(...corners.map(c => c[0]))) - 1),
    Math.max(0, Math.floor(Math.min(...corners.map(c => c[1]))) - 1),
    Math.min(image.getWidth(), Math.ceil(Math.max(...corners.map(c => c[0]))) + 2),
    Math.min(image.getHeight(), Math.ceil(Math.max(...corners.map(c => c[1]))) + 2),
  ];
  const data = await image.readRasters({ window, samples: [0, 1, 2], interleave: true });
  const [windowWidth, windowHeight] = [window[2] - window[0], window[3] - window[1]];
  const png = new PNG({ width, height });
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const [x, y] = pixel(w + (col + 0.5) * resolutionM, n - (row + 0.5) * resolutionM);
      const offset = (row * width + col) * 4;
      for (let band = 0; band < 3; band++) {
        png.data[offset + band] = Math.round(bilinear(data, windowWidth, windowHeight, x - window[0] - 0.5, y - window[1] - 0.5, band));
      }
      png.data[offset + 3] = 255;
    }
  }
  return {
    id: item.id, datetime: item.properties.datetime, gsdM: item.properties.gsd, href,
    bounds: [w, n - height * resolutionM, w + width * resolutionM, n], width, height,
    png: PNG.sync.write(png),
  };
}
