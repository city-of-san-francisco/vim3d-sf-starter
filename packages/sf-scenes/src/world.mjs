export function venueWorld({ origin: [longitude, latitude], world: { timezone, elevationM, datetime, sky = true, sun = true } }) {
  if (typeof timezone !== 'string' || !timezone || (elevationM !== undefined && !Number.isFinite(elevationM))
    || typeof sky !== 'boolean' || typeof sun !== 'boolean'
    || (datetime !== undefined && (!/T.*(?:Z|[+-]\d\d:\d\d)$/.test(datetime) || !Number.isFinite(Date.parse(datetime))))) {
    throw new Error('Expected an IANA timezone, optional elevation in metres, and optional ISO datetime with offset');
  }
  new Intl.DateTimeFormat('en', { timeZone: timezone });
  return { crs: 'EPSG:4326', latitude, longitude, elevationM, timezone, datetime, sky, sun };
}

export function worldCommands(world, { skyIntensity, skyLighting, sunIntensity, ao, viewTransform } = {}) {
  for (const value of [skyIntensity, sunIntensity, ao?.radius, ao?.strength]) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error('Scene lighting requires nonnegative finite values');
    }
  }
  if (ao?.radius === 0 || ao?.strength > 1) throw new Error('Scene AO requires positive radius and strength from 0 to 1');
  if (skyLighting !== undefined && typeof skyLighting !== 'boolean') throw new Error('Scene sky lighting must be a boolean');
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
    ...(ao ? ['ao on', `ao radius ${ao.radius ?? 1}`, `ao strength ${ao.strength ?? 1}`] : []),
    ...(viewTransform !== undefined ? [`view transform ${viewTransform}`] : []),
  ];
}

export function mapMetadata(world, bbox, materials, featureSources, scenes, projection, sceneWorlds = {}) {
  const frame = { projection: 'WGS84 local tangent plane', unit: 'metre', axes: { east: '+X', up: '+Y', north: '-Z' }, bbox };
  const textureMaterials = Object.fromEntries(Object.entries(materials).map(([key, material]) => [key, {
    ...material, baseColorTexture: `../materials/${material.baseColorTexture}`,
    source: `https://ambientcg.com/view?id=${material.baseColorTexture.replace(/\.jpg$/, '')}`,
    license: 'CC0-1.0',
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
