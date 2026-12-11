export function venueWorld({ origin: [longitude, latitude], world: { timezone, elevationM, datetime, sky = true, sun = true } }) {
  if (typeof timezone !== 'string' || !timezone || (elevationM !== undefined && !Number.isFinite(elevationM))
    || typeof sky !== 'boolean' || typeof sun !== 'boolean'
    || (datetime !== undefined && (!/T.*(?:Z|[+-]\d\d:\d\d)$/.test(datetime) || !Number.isFinite(Date.parse(datetime))))) {
    throw new Error('Expected an IANA timezone, optional elevation in metres, and optional ISO datetime with offset');
  }
  new Intl.DateTimeFormat('en', { timeZone: timezone });
  return { crs: 'EPSG:4326', latitude, longitude, elevationM, timezone, datetime, sky, sun };
}

const pathTraceSettings = {
  bounces: { keys: ['max', 'diffuse', 'glossy', 'transmission', 'volume', 'transparent'], max: 1024, valid: Number.isInteger },
  clamp: { keys: ['direct', 'indirect'], max: 100000000, valid: Number.isFinite },
};

function pathTraceCommands(settings) {
  return Object.entries(settings).flatMap(([group, values]) => {
    const limits = pathTraceSettings[group];
    if (!Object.hasOwn(pathTraceSettings, group)) throw new Error(`Invalid pathtrace setting: ${group}`);
    return Object.entries(values).map(([kind, value]) => {
      if (!limits.keys.includes(kind) || !limits.valid(value) || value < 0 || value > limits.max) {
        throw new Error(`Invalid pathtrace ${group} ${kind}: ${value}`);
      }
      return `pathtrace ${group} ${kind} ${value}`;
    });
  });
}

export function worldCommands(world, { skyIntensity, skyLighting, sunIntensity, environment, ao, viewTransform, pathTracing, haze } = {}) {
  for (const value of [skyIntensity, sunIntensity, environment?.intensity, environment?.air, environment?.dust, environment?.ozone, ao?.radius, ao?.strength, haze?.density]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error('Scene lighting requires nonnegative finite values');
    }
  }
  if (ao?.radius === 0 || ao?.strength > 1) throw new Error('Scene AO requires positive radius and strength from 0 to 1');
  if (haze && (!Number.isFinite(haze.density) || !Array.isArray(haze.color) || haze.color.length !== 3
    || !haze.color.every(value => Number.isFinite(value) && value >= 0))) {
    throw new Error('Scene haze requires a density and a nonnegative RGB triple');
  }
  if (haze && ((haze.anisotropy !== undefined && !(Math.abs(haze.anisotropy) < 1))
    || (haze.height !== undefined && !(Number.isFinite(haze.height) && haze.height >= 0)))) {
    throw new Error('Scene haze anisotropy must be in (-1, 1) and its height nonnegative');
  }
  if (skyLighting !== undefined && typeof skyLighting !== 'boolean') throw new Error('Scene sky lighting must be a boolean');
  if (environment && !['nishita', 'off', 'hdr'].includes(environment.mode)) throw new Error('Invalid scene environment mode');
  if (environment?.mode === 'hdr' && !/^[\w./-]+\.(hdr|exr)$/i.test(environment.asset ?? '')) {
    throw new Error('An hdr scene environment needs a relative .hdr or .exr asset path');
  }
  if (environment?.rotation !== undefined && !Number.isFinite(environment.rotation)) throw new Error('Invalid scene environment rotation');
  if (viewTransform !== undefined && !['standard', 'agx'].includes(viewTransform)) throw new Error('Invalid scene view transform');
  return [
    `world origin ${world.latitude} ${world.longitude} ${world.elevationM ?? 0}`,
    `world timezone ${world.timezone}`,
    ...(world.datetime ? [`world datetime ${world.datetime}`] : []),
    `world sky ${world.sky ? 'on' : 'off'}`,
    `world sun ${world.sun ? 'on' : 'off'}`,
    ...(skyIntensity !== undefined ? [`world sky intensity ${skyIntensity}`] : []),
    ...(skyLighting !== undefined ? [`world sky lighting ${skyLighting ? 'on' : 'off'}`] : []),
    ...(sunIntensity !== undefined ? [`world sun intensity ${sunIntensity}`] : []),
    ...(haze ? [`world haze density ${haze.density}`, `world haze color ${haze.color.join(' ')}`] : []),
    ...(haze?.anisotropy !== undefined ? [`world haze anisotropy ${haze.anisotropy}`] : []),
    ...(haze?.height !== undefined ? [`world haze height ${haze.height}`] : []),
    ...(environment ? [environment.mode === 'hdr' ? `world environment hdr ${environment.asset}` : `world environment ${environment.mode}`] : []),
    ...(environment?.rotation !== undefined ? [`world environment rotation ${environment.rotation}`] : []),
    ...(environment?.intensity !== undefined ? [`world environment intensity ${environment.intensity}`] : []),
    ...(environment?.air !== undefined ? [`world environment air ${environment.air}`] : []),
    ...(environment?.dust !== undefined ? [`world environment dust ${environment.dust}`] : []),
    ...(environment?.ozone !== undefined ? [`world environment ozone ${environment.ozone}`] : []),
    ...(ao ? ['ao on', `ao radius ${ao.radius ?? 1}`, `ao strength ${ao.strength ?? 1}`] : []),
    ...(viewTransform !== undefined ? [`view transform ${viewTransform}`] : []),
    ...(pathTracing ? pathTraceCommands(pathTracing) : []),
  ];
}

export function mapMetadata(world, bbox, materials, featureSources, scenes, projection, sceneWorlds = {}) {
  const frame = { projection: 'WGS84 local tangent plane', unit: 'metre', axes: { east: '+X', up: '+Y', north: '-Z' }, bbox };
  const textureMaterials = Object.fromEntries(Object.entries(materials).map(([key, material]) => [key, {
    ...material, baseColorTexture: `../materials/${material.baseColorTexture}`,
    source: material.source ?? `https://ambientcg.com/view?id=${material.baseColorTexture.replace(/\.jpg$/, '')}`,
    license: material.license ?? 'CC0-1.0',
  }]));
  const lines = [
    '{',
    '  "version": 1,',
    `  "world": ${JSON.stringify(world)},`,
    ...(Object.keys(sceneWorlds).length ? [`  "sceneWorlds": ${JSON.stringify(sceneWorlds)},`] : []),
    `  "frame": ${JSON.stringify(frame)},`,
    `  "materials": ${JSON.stringify(textureMaterials)},`,
    '  "featureSources": {',
  ];
  for (const [i, [id, collection]] of [...featureSources].entries()) {
    const { features, ...meta } = collection;
    lines.push(`    ${JSON.stringify(id)}: {${JSON.stringify(meta).slice(1, -1)},"features":[`,
      features.map(value => `      ${JSON.stringify(value)}`).join(',\n'),
      `    ]}${i === featureSources.size - 1 ? '' : ','}`);
  }
  lines.push('  },', '  "scenes": {');
  for (const [i, [name, meshes]] of [...scenes].entries()) {
    const objects = meshes.map(mesh => ({
      name: mesh.name, feature: mesh.feature, material: mesh.material, roofMaterial: mesh.roofMaterial,
      centerMeters: [mesh.center[0], mesh.centerY ?? mesh.base + mesh.size[1] / 2, mesh.center[1]],
      centerWgs84: projection.wgs84(mesh.center),
      boundsMeters: mesh.boundsMeters,
    }));
    lines.push(`    ${JSON.stringify(name)}: [`,
      objects.map(value => `      ${JSON.stringify(value)}`).join(',\n'),
      `    ]${i === scenes.size - 1 ? '' : ','}`);
  }
  return [...lines, '  }', '}', ''].join('\n');
}
