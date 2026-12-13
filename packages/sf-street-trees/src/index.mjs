const families = [
  ['myrtle', '#44ba9b', 'round', /^(Lophostemon|Tristaniopsis|Metrosideros|Callistemon|Melaleuca|Corymbia|Eucalyptus|Leptospermum|Agonis)\b/i],
  ['fig', '#7dca5d', 'round', /^Ficus\b/i],
  ['pittosporum', '#b1d450', 'round', /^Pittosporum\b/i],
  ['plane', '#ecb650', 'spread', /^Platanus\b/i],
  ['rose', '#ec8c79', 'spread', /^(Prunus|Pyrus|Malus|Eriobotrya|Crataegus|Sorbus|Photinia|Heteromeles|Lyonothamnus|Rhaphiolepis)\b/i],
  ['palm', '#79cdd8', 'palm', /^(Phoenix|Washingtonia|Trachycarpus|Syagrus|Archontophoenix|Butia|Chamaerops|Livistona|Brahea|Sabal)\b/i],
  ['conifer', '#559695', 'spire', /^(Pinus|Cupressus|Hesperocyparis|Sequoia|Cedrus|Juniperus|Podocarpus|Araucaria|Picea|Abies|Thuja)\b/i],
];

const other = ['other', '#779a57', 'round'];
const unknown = ['unknown', '#a5a58d', 'round'];
const diameter = value => {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?\s*"?\s*$/.exec(value ?? '');
  return match ? (Number(match[1]) + Number(match[2] ?? match[1])) / 2 : 0;
};
const plotWidth = value => Number(/^\s*(?:width\s+)?(\d+(?:\.\d+)?)\s*ft\b/i.exec(value ?? '')?.[1] ?? 0);

export function treeStyle({ treeid, species, mapdbh, plotsize } = {}) {
  const scientific = (species ?? '').split('::', 1)[0].trim();
  const [group, color, shape] = families.find(([, , , pattern]) => pattern.test(scientific))
    ?? (/^[a-z]+\s+[a-z]/i.test(scientific) ? other : unknown);
  let seed = 2166136261;
  for (const char of String(treeid ?? '')) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const fraction = (seed >>> 8) / 0x1000000;
  const dbh = diameter(mapdbh);
  const width = plotWidth(plotsize);
  const size = dbh || (width ? width * 2 : 9);
  const radius = Math.min(6.4, 0.95 + 0.59 * Math.sqrt(size)) * (0.9 + 0.2 * fraction);
  const height = Math.min(17, 2.6 + 1.36 * Math.sqrt(size)) * (0.9 + 0.2 * fraction);
  return { group, color, shape, radius, height, yaw: fraction * Math.PI * 2 };
}
