export const scoreTiers = [
  { min: 90, id: '90-plus', color: '#43f390' },
  { min: 80, id: '80s', color: '#ffd24d' },
  { min: 70, id: '70s', color: '#ff8339' },
  { min: 0, id: 'below-70', color: '#ff475b' },
];

export function scoreTier(value) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') return;
  const score = Number(value);
  if (!Number.isFinite(score) || score > 100) return;
  return scoreTiers.find(({ min }) => score >= min);
}

const riskLevels = ['unknown', 'low', 'moderate', 'high'];

export function violationRisk(value) {
  const label = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return riskLevels.find(risk => label === `${risk} risk`) ?? 'unknown';
}

export function latestScoredInspections(rows) {
  const byBusiness = new Map();
  for (const row of rows) {
    const { business_id: id, inspection_id: inspectionId, inspection_date: date, inspection_score } = row;
    const tier = scoreTier(inspection_score);
    if (!id || !inspectionId || !Number.isFinite(Date.parse(date)) || !tier) continue;
    const key = `${date}/${inspectionId}`;
    const rank = riskLevels.indexOf(violationRisk(row.risk_category));
    const prev = byBusiness.get(id);
    if (!prev || key > prev.key) byBusiness.set(id, { key, row, tier, rank });
    else if (key === prev.key) prev.rank = Math.max(prev.rank, rank);
  }
  return [...byBusiness.values()].map(({ row, tier, rank }) => ({
    row, score: Number(row.inspection_score), tier, risk: riskLevels[rank],
  }));
}

export const sectorColors = {
  food: '#ff6da8', retail: '#49dfec', 'arts-nightlife': '#bd9aff', services: '#6e9bff', other: '#aab3bd',
};

export function businessSector(value) {
  const code = String(value ?? '').trim();
  if (!/^\d{2,6}$/.test(code)) return 'other';
  if (code.startsWith('7225')) return 'food';
  if (code.startsWith('7224') || code.startsWith('71')) return 'arts-nightlife';
  if (code.startsWith('72')) return 'food';
  if (['44', '45'].includes(code.slice(0, 2))) return 'retail';
  if (['51', '52', '53', '54', '55', '56', '61', '62', '81'].includes(code.slice(0, 2))) return 'services';
  return 'other';
}

const dayMs = 86400000;

export function businessStatus(row, asOf = row.data_as_of) {
  const now = Date.parse(asOf);
  const start = Date.parse(row.location_start_date);
  const end = Date.parse(row.location_end_date);
  if (!Number.isFinite(now) || !Number.isFinite(start) || start > now
    || (row.location_end_date && !Number.isFinite(end))) return 'unknown';
  if (Number.isFinite(end) && end <= now) return now - end <= 365 * dayMs ? 'recently-closed' : 'inactive';
  if (/administratively closed/i.test(row.administratively_closed ?? '')) return 'inactive';
  return now - start <= 365 * dayMs ? 'recently-opened' : 'active';
}

export function corridorVitality(rows) {
  const sectors = Object.fromEntries(Object.keys(sectorColors).map(sector => [sector, 0]));
  let active = 0, opened = 0, closed = 0;
  for (const row of rows) {
    const status = businessStatus(row);
    if (status === 'recently-closed') closed++;
    if (status !== 'active' && status !== 'recently-opened') continue;
    active++;
    if (status === 'recently-opened') opened++;
    sectors[businessSector(row.self_reported_naics_code)]++;
  }
  return { active, opened, closed, sectors, index: Math.max(0, active + opened - closed) };
}
