const INCHES_TO_METERS = 0.0254;

export const FLOOD_SCENARIOS = Object.freeze({
  baseline: {
    id: 'baseline',
    label: 'Baseline MHHW (No Surge)',
    seaLevelRiseIn: 0,
    stormSurgeIn: 0,
    waterLevelM: 0,
    waterColor: '#2c647d',
    zoneColor: '#4da3c4',
  },
  'storm-100yr': {
    id: 'storm-100yr',
    label: '100-Year Coastal Storm (42")',
    seaLevelRiseIn: 0,
    stormSurgeIn: 42,
    waterLevelM: Number((42 * INCHES_TO_METERS).toFixed(2)),
    waterColor: '#226b8a',
    zoneColor: '#3f95b8',
  },
  'slr-24-storm': {
    id: 'slr-24-storm',
    label: '24" Sea Level Rise + 100-Year Storm (66")',
    seaLevelRiseIn: 24,
    stormSurgeIn: 42,
    waterLevelM: Number((66 * INCHES_TO_METERS).toFixed(2)),
    waterColor: '#1b5f80',
    zoneColor: '#2f82ab',
  },
  'slr-66-storm': {
    id: 'slr-66-storm',
    label: '66" Sea Level Rise + 100-Year Storm (108")',
    seaLevelRiseIn: 66,
    stormSurgeIn: 42,
    waterLevelM: Number((108 * INCHES_TO_METERS).toFixed(2)),
    waterColor: '#164f70',
    zoneColor: '#236b96',
  },
  'extreme-surge': {
    id: 'extreme-surge',
    label: 'Unmitigated Extreme Surge (144")',
    seaLevelRiseIn: 84,
    stormSurgeIn: 60,
    waterLevelM: Number((144 * INCHES_TO_METERS).toFixed(2)),
    waterColor: '#103f5c',
    zoneColor: '#1a567d',
  },
});

export function resolveFloodScenario(input = 'slr-66-storm') {
  if (typeof input === 'string') {
    const preset = FLOOD_SCENARIOS[input];
    if (!preset) throw new Error(`Unknown flood scenario: ${input}`);
    return { ...preset };
  }
  if (!input || typeof input !== 'object') {
    throw new Error('Flood scenario must be a preset name or options object');
  }
  const base = input.scenario ? resolveFloodScenario(input.scenario) : { ...FLOOD_SCENARIOS['slr-66-storm'] };
  const seaLevelRiseIn = input.seaLevelRiseIn ?? base.seaLevelRiseIn;
  const stormSurgeIn = input.stormSurgeIn ?? base.stormSurgeIn;
  const waterLevelM = input.waterLevelM ?? Number(((seaLevelRiseIn + stormSurgeIn) * INCHES_TO_METERS).toFixed(2));
  if (!Number.isFinite(waterLevelM) || waterLevelM < -5 || waterLevelM > 30) {
    throw new Error(`Invalid flood waterLevelM: ${waterLevelM}`);
  }
  return {
    ...base,
    ...input,
    seaLevelRiseIn,
    stormSurgeIn,
    waterLevelM,
  };
}

export function classifyAssetRisk(depthM, freeboardM = 0.5) {
  if (depthM >= 1.5) return 'submerged';
  if (depthM > 0) return 'inundated';
  if (depthM > -freeboardM) return 'threatened';
  return 'dry';
}

export function analyzeInundation(grid, {
  scenario = 'slr-66-storm',
  waterLevelM,
  datumM = 0,
  seawall = null,
  assets = [],
} = {}) {
  if (!grid || !Array.isArray(grid.heights) || !Number.isInteger(grid.columns) || !Number.isInteger(grid.rows)) {
    throw new Error('analyzeInundation requires a valid DEM heightfield grid');
  }
  const resolved = resolveFloodScenario(waterLevelM !== undefined ? { scenario, waterLevelM } : scenario);
  const { columns, rows, origin: [x0, z0], spacing: [dx, dz], heights } = grid;
  const effectiveWaterM = seawall?.built && Number.isFinite(seawall.crestElevationM) && seawall.crestElevationM >= resolved.waterLevelM
    ? Math.min(resolved.waterLevelM, seawall.interiorLevelM ?? 0)
    : resolved.waterLevelM;

  const cellAreaM2 = Math.abs(dx * dz);
  let floodedCells = 0;
  let maxDepthM = 0;
  let sumDepthM = 0;
  const depths = new Float32Array(heights.length);

  for (let i = 0; i < heights.length; i++) {
    const absElevationM = heights[i] + datumM;
    const depth = Math.max(0, effectiveWaterM - absElevationM);
    depths[i] = depth;
    if (depth > 0) {
      floodedCells++;
      sumDepthM += depth;
      if (depth > maxDepthM) maxDepthM = depth;
    }
  }

  const sampleAbsolute = (x, z) => {
    const u = (x - x0) / dx;
    const v = (z - z0) / dz;
    if (u < 0 || v < 0 || u > columns - 1 || v > rows - 1) return null;
    const c0 = Math.min(columns - 2, Math.max(0, Math.floor(u)));
    const r0 = Math.min(rows - 2, Math.max(0, Math.floor(v)));
    const fu = u - c0;
    const fv = v - r0;
    const h00 = heights[r0 * columns + c0];
    const h10 = heights[r0 * columns + c0 + 1];
    const h01 = heights[(r0 + 1) * columns + c0];
    const h11 = heights[(r0 + 1) * columns + c0 + 1];
    const h = h00 * (1 - fu) * (1 - fv) + h10 * fu * (1 - fv) + h01 * (1 - fu) * fv + h11 * fu * fv;
    return h + datumM;
  };

  const assetReports = assets.map(asset => {
    const [x, z] = asset.position;
    const groundElevationM = sampleAbsolute(x, z);
    if (groundElevationM === null) {
      return { id: asset.id, name: asset.name, kind: asset.kind, status: 'out-of-bounds', groundElevationM: null, depthM: null };
    }
    const rawDepthM = effectiveWaterM - groundElevationM;
    const depthM = Math.max(0, rawDepthM);
    return {
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      groundElevationM: Number(groundElevationM.toFixed(2)),
      depthM: Number(depthM.toFixed(2)),
      status: classifyAssetRisk(rawDepthM, asset.freeboardM ?? 0.5),
    };
  });

  return {
    scenario: resolved.id,
    waterLevelM: resolved.waterLevelM,
    effectiveWaterM,
    seawallProtected: Boolean(seawall?.built && seawall.crestElevationM >= resolved.waterLevelM),
    totalCells: heights.length,
    floodedCells,
    floodedFraction: heights.length ? Number((floodedCells / heights.length).toFixed(4)) : 0,
    floodedAreaM2: Math.round(floodedCells * cellAreaM2),
    maxDepthM: Number(maxDepthM.toFixed(2)),
    meanDepthM: floodedCells ? Number((sumDepthM / floodedCells).toFixed(2)) : 0,
    depths,
    assets: assetReports,
  };
}
