import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createHeightLookup, featureCentroid, FEET_TO_METRES, heightLimitColor, parseHeightBulk, roofHeadroom,
  ZONING_CATEGORIES, zoningCategory, zoningColor,
} from '../src/index.mjs';

const square = (west, south, size) => ({ type: 'Polygon', coordinates: [[
  [west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south],
]] });

test('height and bulk labels parse into a limit in feet and metres with the bulk district', () => {
  assert.deepEqual(parseHeightBulk({ height: '40-X', gen_hght: '40' }),
    { label: '40-X', kind: 'height', heightFt: 40, heightM: 40 * FEET_TO_METRES, heightsFt: [40], bulk: 'X' });
  const tiered = parseHeightBulk({ height: '50/85/550-TB', gen_hght: '550' });
  assert.deepEqual([tiered.heightFt, tiered.heightsFt, tiered.bulk], [550, [50, 85, 550], 'TB']);
  const flex = parseHeightBulk({ height: '65-TI/240 Flex Zone-TI', gen_hght: '240' });
  assert.deepEqual([flex.heightFt, flex.bulk], [240, 'TI/240']);
  assert.equal(parseHeightBulk({ height: '40//40-R-4' }).heightFt, 40);
  assert.equal(parseHeightBulk({ height: 'OS', gen_hght: '9999' }).kind, 'open-space');
  assert.equal(parseHeightBulk({ height: 'Special Height District', gen_hght: '4444' }).heightM, null);
  assert.equal(parseHeightBulk({}).kind, 'unknown');
  assert.deepEqual([['MB-RA', '8888'], ['HP', '6666'], ['USCG/Caltrans', '1111'], ['None Stated', '2222'], ['XYZ', '120']]
    .map(([height, gen_hght]) => [parseHeightBulk({ height, gen_hght }).kind, parseHeightBulk({ height, gen_hght }).heightFt]),
  [['redevelopment', null], ['redevelopment', null], ['special', null], ['unknown', null], ['special', null]]);
});

test('zoning districts fall into LBCS-coloured categories with a stable shade per code', () => {
  assert.equal(zoningCategory({ gen: 'Mixed Use', zoning_sim: 'NCT-3' }), 'mixed-use');
  assert.equal(zoningCategory({ gen: 'Residential' }), 'residential');
  assert.equal(zoningCategory({ zoning_sim: 'PDR-1-G' }), 'industrial');
  assert.equal(zoningCategory({ zoning_sim: 'RH-2' }), 'residential');
  assert.equal(zoningCategory({ zoning_sim: 'P' }), 'public');
  assert.equal(zoningCategory({}), 'other');
  assert.equal(ZONING_CATEGORIES.residential.color, '#ffff00');
  const shade = zoningColor({ gen: 'Residential', zoning_sim: 'RH-2' });
  assert.match(shade, /^#[0-9a-f]{6}$/);
  assert.equal(zoningColor({ gen: 'Residential', zoning_sim: 'RH-2' }), shade);
  assert.notEqual(zoningColor({ gen: 'Residential', zoning_sim: 'RM-1' }), shade);
  assert.equal(zoningColor({ gen: 'Public', zoning_sim: 'P' }, { spread: 0 }), '#0000ff');
});

test('height limits map onto viridis on a log scale', () => {
  assert.equal(heightLimitColor(25), '#440154');
  assert.equal(heightLimitColor(1000), '#fde725');
  assert.equal(heightLimitColor(5000), '#fde725');
  assert.equal(heightLimitColor(null), ZONING_CATEGORIES.other.color);
  assert.notEqual(heightLimitColor(65), heightLimitColor(400));
});

test('roof headroom compares a measured roof with the mapped limit', () => {
  const limit = parseHeightBulk({ height: '65-X', gen_hght: '65' });
  assert.equal(roofHeadroom(8, limit).kind, 'headroom');
  assert.equal(roofHeadroom(18.5, limit).kind, 'near-limit');
  assert.equal(roofHeadroom(20.5, limit).kind, 'near-limit');
  assert.equal(roofHeadroom(25, limit).kind, 'above-limit');
  assert.ok(Math.abs(roofHeadroom(10, limit).headroomM - (65 * FEET_TO_METRES - 10)) < 1e-9);
  assert.equal(roofHeadroom(10, parseHeightBulk({ height: 'OS', gen_hght: '9999' })).kind, 'no-limit');
  assert.equal(roofHeadroom(10, null).kind, 'no-limit');
});

test('the height lookup finds the district under a point and respects holes', () => {
  const donut = { type: 'Polygon', coordinates: [
    square(0, 0, 10).coordinates[0], square(4, 4, 2).coordinates[0],
  ] };
  const lookup = createHeightLookup([
    { type: 'Feature', geometry: donut, properties: { height: '40-X', gen_hght: '40' } },
    { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [square(4.5, 4.5, 1).coordinates] },
      properties: { height: '400-S', gen_hght: '400' } },
    { type: 'Feature', geometry: null, properties: {} },
  ]);
  assert.equal(lookup([1, 1]).heightFt, 40);
  assert.equal(lookup([5, 5]).heightFt, 400);
  assert.equal(lookup([20, 20]), null);
  assert.deepEqual(featureCentroid(square(0, 0, 2)), [1, 1]);
  const [lon, lat] = featureCentroid(square(-122.4085, 37.7815, 0.0002));
  assert.ok(Math.abs(lon + 122.4084) < 1e-9 && Math.abs(lat - 37.7816) < 1e-9);
});
