import { socrataGeoJSON } from '@constructive-3d/tiles';
import { license, sourceRequest } from '../sources.mjs';

const cgs = 'https://services2.arcgis.com/zr3KAIbsRSUyARHG/arcgis/rest/services/CGS_Liquefaction_Zones/FeatureServer/0';
export const cgsCredit = 'Modified from California Geological Survey, Webservice of Official Map of Seismic Hazard Zones (2018)';
export const seismicSources = {
  liquefaction: {
    title: 'CGS Seismic Hazards Program: Liquefaction Zones',
    publisher: 'California Geological Survey, California Department of Conservation',
    datasetUrl: cgs,
    license: { name: 'CGS publication terms', url: 'https://www.arcgis.com/home/item.html?id=d5e0710599684346ae25ca9c4c943fce' },
  },
  softStory: {
    title: 'Soft-Story Properties',
    publisher: 'City and County of San Francisco, Department of Building Inspection (DataSF)',
    datasetUrl: 'https://data.sf.gov/d/beah-shgi',
    license,
  },
};

function socrataReader(url, geomField, idField, maxFeatures) {
  return socrataGeoJSON(url, { geomField, idField, pageSize: 1000, maxFeatures });
}

async function readFeatures(reader, bbox, max, fetch, signal) {
  const features = [];
  for await (const batch of reader.query(bbox, { fetch, signal })) features.push(...batch);
  if (features.length > max) throw new Error('Seismic DataSF feature budget exceeded');
  return features;
}

export async function loadSeismicData(bbox, { fetchPage = globalThis.fetch, signal = AbortSignal.timeout(30000) } = {}) {
  const hazardUrl = new URL(cgs + '/query');
  hazardUrl.search = new URLSearchParams({
    f: 'geojson', geometry: bbox.join(','), geometryType: 'esriGeometryEnvelope',
    inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', where: '1=1',
    outFields: 'OBJECTID', resultRecordCount: '100', orderByFields: 'OBJECTID',
  });
  const storyUrl = new URL('https://data.sf.gov/resource/beah-shgi.geojson');
  storyUrl.searchParams.set('$select', 'point,parcel_number,status,:id as source_id');
  const buildingUrl = new URL(sourceRequest('building-footprints').requestUrl);
  buildingUrl.searchParams.set('$select', buildingUrl.searchParams.get('$select') + ',mblr');

  const [hazards, stories, buildings] = await Promise.all([
    (async () => {
      const response = await fetchPage(hazardUrl, { signal });
      if (!response.ok) throw new Error(`CGS liquefaction zones: HTTP ${response.status}`);
      const data = await response.json();
      if (data.type !== 'FeatureCollection' || !Array.isArray(data.features) || data.exceededTransferLimit
        || data.properties?.exceededTransferLimit || data.features.length >= 100) {
        throw new Error('Invalid or truncated CGS liquefaction zones response');
      }
      return data.features;
    })(),
    readFeatures(socrataReader(storyUrl, 'point', 'source_id', 1201), bbox, 1200, fetchPage, signal),
    readFeatures(socrataReader(buildingUrl, 'shape', 'sf16_bldgid', 8001), bbox, 8000, fetchPage, signal),
  ]);
  return { hazards, stories, buildings };
}
