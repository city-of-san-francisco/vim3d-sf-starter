export function slug(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
}

function polygonPart(stem, part, count) {
  return count > 1 ? `${stem}.p${part}` : stem;
}

const layerNamers = {
  buildings({ prefix, id, landmark, part, count, suffix }) {
    const stem = polygonPart(slug(landmark) || `${prefix || 'building'}-${slug(id) || 'unknown'}`, part, count);
    return `${stem}--${suffix}`;
  },
  streets({ prefix, id, label, part, count, segment }) {
    const stem = polygonPart(`${prefix || 'street'}-${slug(label) || slug(id) || 'unknown'}`, part, count);
    return `${stem}--seg-${segment}`;
  },
  parks({ prefix, id, label, part, count }) {
    return polygonPart(`${prefix || 'park'}-${slug(label) || slug(id) || 'unknown'}`, part, count);
  },
};

export function layerMeshNamer({ kind, meshNamePrefix }) {
  return details => layerNamers[kind]({ ...details, prefix: slug(meshNamePrefix) });
}

export function eventMeshName(eventId, part) {
  return `${slug(eventId)}--${slug(part)}`;
}

export const groundMeshName = 'district-ground';

export function uniqueMeshNames(boxes) {
  const reserved = new Set(boxes.map(box => box.name));
  const used = new Set();
  const nextSuffix = new Map();
  return boxes.map(box => {
    const stem = box.name;
    let name = stem;
    if (used.has(stem)) {
      let suffix = nextSuffix.get(stem) ?? 2;
      do name = `${stem}--${suffix++}`; while (reserved.has(name) || used.has(name));
      nextSuffix.set(stem, suffix);
    }
    used.add(name);
    return name === stem ? box : { ...box, name };
  });
}
