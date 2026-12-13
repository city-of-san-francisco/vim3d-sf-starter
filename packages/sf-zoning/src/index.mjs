export const FEET_TO_METRES = 0.3048;

// SF Planning writes these repeated-digit codes in `gen_hght` instead of a height in feet: open space,
// districts whose height is set elsewhere (redevelopment plans, special districts) and unmapped land.
export const HEIGHT_SENTINELS = Object.freeze({
  1111: 'special', // USCG/Caltrans
  2222: 'unknown', // None Stated
  3333: 'special', // Job Corps
  4444: 'special', // Special Height District
  5555: 'redevelopment', // CP, Candlestick Point
  6666: 'redevelopment', // HP, Hunters Point
  7777: 'redevelopment', // HP-RA
  8888: 'redevelopment', // MB-RA, Mission Bay
  9999: 'open-space', // OS
});

// American Planning Association LBCS function colours; mixed use takes the orange between residence and sales.
export const ZONING_CATEGORIES = Object.freeze({
  residential: { label: 'Residential', lbcs: 1000, color: '#ffff00' },
  commercial: { label: 'Commercial', lbcs: 2000, color: '#ff0000' },
  'mixed-use': { label: 'Mixed use', lbcs: null, color: '#ff7f00' },
  industrial: { label: 'Industrial', lbcs: 3000, color: '#a020f0' },
  public: { label: 'Public', lbcs: 4000, color: '#0000ff' },
  other: { label: 'Other', lbcs: null, color: '#bebebe' },
});

const generalCategories = { residential: 'residential', commercial: 'commercial', 'mixed use': 'mixed-use',
  mixed: 'mixed-use', industrial: 'industrial', public: 'public' };

export function zoningCategory(properties = {}) {
  const general = generalCategories[String(properties.gen ?? '').trim().toLowerCase()];
  if (general) return general;
  const code = String(properties.zoning_sim ?? properties.zoning ?? '').toUpperCase();
  if (/^(RH|RM|RTO|RC)/.test(code)) return 'residential';
  if (/^(NC|C-|MUR|MUG|MUO|UMU|DTR|SPD|CMUO|RED|WMUG|SALI)/.test(code)) return 'mixed-use';
  if (/^(PDR|M-)/.test(code)) return 'industrial';
  if (/^P\b|^P$/.test(code)) return 'public';
  return 'other';
}

const hex = value => {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) throw new Error(`Expected a #rrggbb colour, received ${value}`);
  return [0, 2, 4].map(i => parseInt(match[1].slice(i, i + 2), 16));
};
const toHex = rgb => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function hash(text) {
  let h = 2166136261;
  for (const char of String(text)) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return (h >>> 0) / 2 ** 32;
}

// A stable shade of the category colour per zoning code, so neighbouring districts of one category read apart.
export function zoningColor(properties = {}, { palette = ZONING_CATEGORIES, spread = 0.28 } = {}) {
  const category = zoningCategory(properties);
  const base = hex(palette[category]?.color ?? ZONING_CATEGORIES.other.color);
  const code = properties.zoning_sim ?? properties.zoning ?? category;
  const t = (hash(code) - 0.5) * 2 * spread;
  return toHex(t < 0 ? mix(base, [0, 0, 0], -t) : mix(base, [255, 255, 255], t));
}

export function parseHeightBulk(properties = {}) {
  const label = String(properties.height ?? '').trim();
  const general = Number(properties.gen_hght);
  const sentinel = HEIGHT_SENTINELS[general];
  const [, heights = '', bulk = null] = /^([\d/]+)(?:-(.+))?$/.exec(label.split(/\s+/)[0]) ?? [];
  const heightsFt = heights.split('/').filter(Boolean).map(Number).filter(Number.isFinite);
  // Numeric limits always lead the label (`40-X`, `50/85/550-TB`); a code like `MB-RA` is never a height.
  const numericLabel = !label || /^\d/.test(label);
  const heightFt = sentinel || !numericLabel ? null
    : Number.isFinite(general) && general > 0 ? general
      : heightsFt.length ? Math.max(...heightsFt) : null;
  return {
    label,
    kind: sentinel ?? (heightFt !== null ? 'height' : numericLabel ? 'unknown' : 'special'),
    heightFt,
    heightM: heightFt === null ? null : heightFt * FEET_TO_METRES,
    heightsFt,
    bulk,
  };
}

// matplotlib's viridis, sampled at nine stops.
const viridis = ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'].map(hex);

export function heightLimitColor(heightFt, { minFt = 25, maxFt = 1000 } = {}) {
  if (!Number.isFinite(heightFt) || heightFt <= 0) return ZONING_CATEGORIES.other.color;
  const t = Math.max(0, Math.min(1, Math.log(heightFt / minFt) / Math.log(maxFt / minFt)));
  const scaled = t * (viridis.length - 1);
  const i = Math.min(viridis.length - 2, Math.floor(scaled));
  return toHex(mix(viridis[i], viridis[i + 1], scaled - i));
}

export const HEADROOM_CLASSES = Object.freeze({
  'above-limit': { label: 'Roof above the mapped limit', color: '#d7263d' },
  'near-limit': { label: 'Within 15% of the limit', color: '#f49d37' },
  headroom: { label: 'Room to grow', color: '#3f88c5' },
  'no-limit': { label: 'No numeric limit mapped', color: '#bdb6aa' },
});

export function roofHeadroom(roofM, limit, { nearRatio = 0.85, toleranceM = 1.5 } = {}) {
  if (!limit || !Number.isFinite(limit.heightM) || !Number.isFinite(roofM) || roofM <= 0) {
    return { kind: 'no-limit', headroomM: null, ratio: null };
  }
  const headroomM = limit.heightM - roofM;
  const ratio = roofM / limit.heightM;
  const kind = headroomM < -toleranceM ? 'above-limit' : ratio >= nearRatio ? 'near-limit' : 'headroom';
  return { kind, headroomM, ratio };
}

function polygonsOf(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function insideRing(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function containsPoint(geometry, point) {
  return polygonsOf(geometry).some(([outer, ...holes]) =>
    insideRing(outer, point) && !holes.some(hole => insideRing(hole, point)));
}

// Shoelace centroid taken about the first vertex, so longitudes near -122 do not cancel out in floating point.
export function ringCentroid(ring) {
  const [ox, oy] = ring[0];
  const local = ring.map(([x, y]) => [x - ox, y - oy]);
  let area = 0, x = 0, y = 0;
  for (let i = 0, j = local.length - 1; i < local.length; j = i++) {
    const cross = local[j][0] * local[i][1] - local[i][0] * local[j][1];
    area += cross;
    x += (local[j][0] + local[i][0]) * cross;
    y += (local[j][1] + local[i][1]) * cross;
  }
  if (Math.abs(area) < 1e-18) {
    const n = local.length;
    return [ox + local.reduce((s, p) => s + p[0], 0) / n, oy + local.reduce((s, p) => s + p[1], 0) / n];
  }
  return [ox + x / (3 * area), oy + y / (3 * area)];
}

export function featureCentroid(geometry) {
  const [largest] = polygonsOf(geometry).map(([outer]) => outer)
    .sort((a, b) => Math.abs(ringCentroidArea(b)) - Math.abs(ringCentroidArea(a)));
  return largest ? ringCentroid(largest) : null;
}

function ringCentroidArea(ring) {
  return ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length];
    return sum + x * ny - nx * y;
  }, 0) / 2;
}

function bounds(geometry) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [outer] of polygonsOf(geometry)) {
    for (const [x, y] of outer) {
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
  }
  return box;
}

// Finds the height and bulk district under a WGS84 point; districts do not overlap, so the first match wins.
export function createHeightLookup(features = []) {
  const districts = features.filter(feature => polygonsOf(feature?.geometry).length)
    .map(feature => ({ feature, box: bounds(feature.geometry), limit: parseHeightBulk(feature.properties) }));
  return point => {
    if (!point) return null;
    const [x, y] = point;
    const hit = districts.find(({ box, feature }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]
      && containsPoint(feature.geometry, point));
    return hit ? { ...hit.limit, feature: hit.feature } : null;
  };
}
