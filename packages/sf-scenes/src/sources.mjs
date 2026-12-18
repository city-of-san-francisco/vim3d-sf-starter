import { snapshotCutoff, snapshotRowLimit } from '@sf-starter/public-safety';
import { resampleGeoJSON } from '@constructive-3d/geojson';
import { socrataGeoJSON } from '@constructive-3d/tiles';

export const license = {
  id: 'PDDL',
  name: 'Open Data Commons Public Domain Dedication and License 1.0',
  url: 'https://opendatacommons.org/licenses/pddl/1-0/',
};

export const usGovernmentPublicDomain = {
  id: 'Public Domain U.S. Government',
  name: 'Public Domain U.S. Government',
  url: 'https://www.usa.gov/government-works',
};

const safetySnapshot = (timestamp, id) => ({
  limit: snapshotRowLimit,
  order: `${timestamp} DESC,${id} DESC,:id DESC`,
  where: now => `${timestamp} >= '${snapshotCutoff(now)}'`,
});

export const sources = {
  'shoreline-and-islands': {
    title: 'SF Shoreline and Islands', dataset: 'txuc-3kzm', geometry: 'the_geom',
    id: 'objectid', fields: [],
  },
  'building-footprints': {
    title: 'Building Footprints', dataset: 'ynuv-fyni', geometry: 'shape',
    id: 'sf16_bldgid', fields: ['hgt_median_m'], height: 'hgt_median_m',
  },
  'development-pipeline': {
    title: 'San Francisco Development Pipeline', dataset: '6jgi-cpb4', geometry: 'latlong',
    id: 'row_id', selectId: ':id AS row_id', fields: ['current_status', 'proposed_units'],
    filter: 'proposed_units > 0', snapshot: { limit: 80, order: 'proposed_units DESC,row_id' },
    license: { id: 'CC0_10', name: 'CC0 1.0 Universal', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  },
  '311-cases': {
    title: '311 Cases', dataset: 'vw6y-z8j6', geometry: 'point_geom',
    id: 'service_request_id', fields: ['requested_datetime'],
    snapshot: { limit: 60, order: 'requested_datetime DESC,service_request_id DESC' },
  },
  '311-recent': {
    title: '311 Cases', dataset: 'vw6y-z8j6', geometry: 'point_geom',
    id: 'service_request_id', fields: ['requested_datetime', 'service_name', 'status_description', 'analysis_neighborhood'],
    filter: "analysis_neighborhood IN ('Mission','Tenderloin','South of Market') AND "
      + "requested_datetime >= to_floating_timestamp(get_utc_date() - 'P7D'::interval, 'America/Los_Angeles')",
    order: 'requested_datetime DESC,service_request_id DESC', maxFeaturesPerTile: 2000,
  },
  'housing-permits': {
    title: 'Building Permits filed on or after January 1, 2013', dataset: 'p4e4-a5a7', geometry: 'location',
    id: 'record_id', fields: ['block', 'lot', 'status', 'proposed_units', 'existing_units'],
    filter: "permit_type IN ('1','2') AND primary_address_flag = 'Y' AND status IN ('filed','approved','issued','complete') AND proposed_units - coalesce(existing_units,0) >= 3",
    snapshot: { limit: 160, order: '(proposed_units - coalesce(existing_units,0)) DESC,filed_date DESC,record_id' },
  },
  'affordable-housing': {
    title: "Mayor's Office of Housing and Community Development Affordable Housing Pipeline", dataset: 'aaxw-2cb8',
    pointColumns: ['longitude', 'latitude'], id: 'source_id', selectId: ':id AS source_id',
    fields: ['project_status', 'mohcd_affordable_units'], filter: 'mohcd_affordable_units > 0',
    snapshot: { limit: 80, order: 'mohcd_affordable_units DESC,source_id' },
  },
  'fire-ems-calls': {
    title: 'Fire Department and Emergency Medical Services Dispatched Calls for Service',
    dataset: 'nuek-vuh3', geometry: 'case_location', id: 'call_number', fields: [],
    snapshot: safetySnapshot('received_dttm', 'call_number'),
  },
  'sfpd-incidents': {
    title: 'Police Department Incident Reports: 2018 to Present',
    dataset: 'wg3w-h783', geometry: 'point', id: 'incident_id', fields: [],
    snapshot: safetySnapshot('incident_datetime', 'incident_id'),
  },
  'restaurant-inspections': {
    title: 'Health Inspection Scores (2016–2019)', dataset: 'pyih-qa8i', geometry: 'business_location',
    publisher: 'San Francisco Department of Public Health',
    id: 'row_id', selectId: ':id AS row_id',
    fields: ['business_id', 'inspection_id', 'inspection_date', 'inspection_score', 'risk_category'],
    filter: 'inspection_score is not null', snapshot: { limit: 2000, order: 'inspection_date DESC,row_id' },
  },
  'registered-businesses': {
    title: 'Registered Business Locations - San Francisco', dataset: 'g8m3-pdis', geometry: 'location',
    publisher: 'Office of the Treasurer & Tax Collector',
    id: 'uniqueid',
    fields: ['location_start_date', 'location_end_date', 'administratively_closed', 'self_reported_naics_code', 'data_as_of'],
    snapshot: { limit: 2500, order: 'uniqueid' },
  },
  'street-centerlines': {
    title: 'Streets – Active and Retired', dataset: '3psu-pn9h', geometry: 'line',
    id: 'cnn', fields: ['streetname', 'classcode', 'oneway', 'layer'], name: 'streetname',
    streetClass: 'classcode', filter: 'active=true',
  },
  'rec-park-properties': {
    title: 'Recreation and Parks Properties', dataset: 'gtr9-ntp6', geometry: 'shape',
    id: 'objectid', fields: ['property_name'], name: 'property_name',
  },
  'sidewalk-widths': {
    title: 'Sidewalk Widths (2014)', dataset: '4g86-grxu', geometry: 'shape',
    id: 'objectid', fields: ['cnn', 'side', 'sidewalk_f'],
  },
  'green-bikeways': {
    title: 'MTA Bike Network Linear Features', dataset: 'ygmz-vaxd', geometry: 'shape',
    id: 'objectid', fields: ['streetname', 'cnn', 'double', 'dir'],
    filter: "surface_tr like '%GREEN PAINT%'",
  },
  'right-of-way': {
    title: 'Right of Way Polygons', dataset: 'h8n7-e4ns', geometry: 'the_geom',
    id: 'fid_1', fields: ['cnn'],
  },
  'curbs-and-islands': {
    title: 'Curbs and Islands', dataset: 'emxt-b6yg', geometry: 'the_geom',
    id: 'objectid', fields: ['layer'],
  },
  'transit-lanes': {
    title: 'Transit Only Lanes', dataset: 'tzh6-6j82', geometry: 'shape',
    id: 'objectid', fields: ['st_name', 'from_st', 'to_st', 'direction', 'status'],
  },
  'street-trees': {
    title: 'San Francisco Street Tree Inventory', dataset: 'tkzw-k3nq', pointColumns: ['longitude', 'latitude'],
    id: 'treeid', fields: ['species', 'dbhrange'],
  },
  'canopy-inventory': {
    title: 'San Francisco Street Tree Inventory', dataset: 'tkzw-k3nq', pointColumns: ['longitude', 'latitude'],
    id: 'treeid', fields: ['species', 'mapdbh', 'plotsize'],
    filter: "planttype = 'Tree' AND (species IS NULL OR (upper(species) NOT LIKE 'STUMP%'"
      + " AND upper(species) NOT LIKE 'PLANTING SITE%' AND upper(species) NOT LIKE 'POTENTIAL SITE%'"
      + " AND upper(species) NOT LIKE 'VACANT%'))",
  },
  'urban-tree-canopy': {
    title: 'Urban Tree Canopy', dataset: 'ni2e-vpbg', geometry: 'the_geom',
    id: 'canopy_id', selectId: ':id as canopy_id', fields: ['t_sqft'],
  },
  'water-bodies': {
    title: 'Water Bodies', dataset: 'xgse-mjer', geometry: 'the_geom',
    id: 'objectid', fields: ['body_name'], name: 'body_name',
  },
  'active-parcels': {
    title: 'Parcels – Active and Retired', dataset: 'acdm-wktn', geometry: 'shape',
    id: 'mapblklot', fields: ['street_name', 'street_type'], filter: 'active=true',
  },
  'analysis-neighborhoods': {
    title: 'Analysis Neighborhoods', dataset: 'j2bu-swwd', geometry: 'the_geom',
    id: 'source_id', selectId: ':id as source_id', fields: ['nhood'],
  },
  'sf-find-neighborhoods': {
    title: 'SF Find Neighborhoods', dataset: 'gfpk-269f', geometry: 'the_geom', publisher: 'San Francisco Planning',
    id: 'source_id', selectId: ':id as source_id', fields: ['name'], name: 'name',
    license: usGovernmentPublicDomain,
  },
  'flood-risk-100yr': {
    title: '100-Year Storm Flood Risk Zone (July 2022)', dataset: 'jzu3-4yxp', geometry: 'the_geom',
    id: 'source_id', selectId: ':id as source_id', fields: [],
  },
  'slr-24-storm-100yr': {
    title: '100-Year Storm + 24" Sea Level Rise', dataset: 'esku-ejgv', geometry: 'the_geom',
    id: 'source_id', selectId: ':id as source_id', fields: ['gridcode', 'depth_ft'],
  },
  'slr-66-storm-100yr': {
    title: '100-Year Storm + 66" Sea Level Rise', dataset: '6ann-usi8', geometry: 'the_geom',
    id: 'source_id', selectId: ':id as source_id', fields: ['slr108'],
  },
  'slr-108-vulnerability-line': {
    title: '108" Inundation Vulnerability Zone Line (Sea Level Rise + 100YR Flood Event)', dataset: '92e4-7ptg', geometry: 'the_geom',
    id: 'objectid', fields: ['name'],
  },
  'fema-flood-hazards': {
    title: 'FEMA FIRM Flood Hazards (Coastal) - 2021 Update', dataset: 'jyce-e25k', geometry: 'the_geom',
    id: 'source_id', selectId: ':id as source_id', fields: ['fld_zone', 'static_bfe'],
  },
  'zoning-districts': {
    title: 'Zoning Map - Zoning Districts', dataset: '3i4a-hu95', geometry: 'the_geom', publisher: 'San Francisco Planning',
    id: 'source_id', selectId: ':id as source_id', fields: ['zoning_sim', 'gen', 'districtna'], name: 'zoning_sim',
  },
  'height-bulk-districts': {
    title: 'Zoning Map - Height and Bulk Districts', dataset: 'h9wh-cg3m', geometry: 'the_geom', publisher: 'San Francisco Planning',
    id: 'source_id', selectId: ':id as source_id', fields: ['height', 'gen_hght'], name: 'height',
    license: usGovernmentPublicDomain,
  },
};

export const pageSize = 1000;

export function sourceRequest(key, { where, tiles = false } = {}) {
  const source = sources[key];
  if (!source) throw new Error(`Unknown source: ${key}`);
  const { title, dataset, geometry, pointColumns, id, selectId, fields, filter } = source;
  const publisher = source.publisher ? `City and County of San Francisco, ${source.publisher} (DataSF)`
    : 'City and County of San Francisco (DataSF)';
  const host = 'https://data.sf.gov';
  const tiledPoint = tiles && pointColumns;
  const requestUrl = new URL(`${host}/resource/${dataset}.${pointColumns && !tiles ? 'json' : 'geojson'}`);
  const columns = tiledPoint ? ['make_point(latitude,longitude) as location'] : (pointColumns ?? [geometry]);
  requestUrl.searchParams.set('$select', [...columns, selectId ?? id, ...fields].join(','));
  const conditions = [filter, where].filter(Boolean).map(term => `(${term})`).join(' AND ');
  if (conditions) requestUrl.searchParams.set('$where', conditions);
  requestUrl.searchParams.set('$order', source.order ?? id);
  return {
    title,
    publisher,
    datasetUrl: `${host}/d/${dataset}`,
    licenseMetadataUrl: `${host}/api/views/${dataset}.json`,
    requestUrl: requestUrl.href,
    license: source.license ?? license,
  };
}

export function sourceFeatures(key, page) {
  const pointColumns = sources[key].pointColumns;
  if (!pointColumns && page.type === 'FeatureCollection' && Array.isArray(page.features)) return page.features;
  if (!pointColumns || !Array.isArray(page)) throw new Error(`Invalid GeoJSON or point rows for ${key}`);
  return page.map(properties => {
    const coordinates = pointColumns.map(column => properties[column] == null ? NaN : Number(properties[column]));
    if (!coordinates.every(Number.isFinite)) throw new Error(`Invalid point coordinates for ${key}`);
    return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties };
  });
}

export async function loadDataSf(key, bbox, {
  where, maxPositions, maxFeatures = 20000, fetchPage = globalThis.fetch,
  signal = AbortSignal.timeout(20000), pageSize: size = pageSize, now,
} = {}) {
  const [west, south, east, north] = bbox;
  if (!bbox.every(Number.isFinite) || !(west >= -180 && east <= 180 && south >= -90 && north <= 90
    && west < east && south < north)) throw new Error('Expected a nonempty WGS84 bounding box');
  if (!Number.isSafeInteger(maxFeatures) || maxFeatures < 1) throw new Error('Invalid feature budget');
  const request = sourceRequest(key, { where });
  const { geometry, id, pointColumns, snapshot } = sources[key];
  const url = new URL(request.requestUrl);
  const features = [];
  const pointBounds = `longitude between ${west} and ${east} AND latitude between ${south} and ${north}`;
  if (snapshot) {
    const spatial = pointColumns ? pointBounds : `within_box(${geometry},${north},${west},${south},${east})`;
    const limit = Math.min(maxFeatures, snapshot.limit);
    url.searchParams.set('$where', [url.searchParams.get('$where'), spatial, snapshot.where?.(now)].filter(Boolean).join(' AND '));
    url.searchParams.set('$order', snapshot.order);
    url.searchParams.set('$limit', String(limit));
    const response = await fetchPage(url, { signal });
    if (!response.ok) throw new Error(`DataSF ${key}: HTTP ${response.status}`);
    features.push(...sourceFeatures(key, await response.json()).slice(0, limit));
  } else if (pointColumns) {
    url.searchParams.set('$where', [url.searchParams.get('$where'), pointBounds].filter(Boolean).join(' AND '));
    url.searchParams.set('$order', `${id},:id`);
    while (features.length < maxFeatures) {
      const limit = Math.min(size, maxFeatures - features.length);
      url.searchParams.set('$limit', String(limit));
      url.searchParams.set('$offset', String(features.length));
      const response = await fetchPage(new URL(url), { signal });
      if (!response.ok) throw new Error(`DataSF ${key}: HTTP ${response.status}`);
      const batch = sourceFeatures(key, await response.json());
      features.push(...batch.slice(0, limit));
      if (batch.length < limit) break;
    }
  } else {
    const reader = socrataGeoJSON(url, { geomField: geometry, idField: id, pageSize: size, maxFeatures });
    for await (const batch of reader.query(bbox, { signal, fetch: fetchPage })) features.push(...batch);
  }
  return maxPositions === undefined ? features
    : resampleGeoJSON({ type: 'FeatureCollection', features }, { maxPositions }).features;
}
