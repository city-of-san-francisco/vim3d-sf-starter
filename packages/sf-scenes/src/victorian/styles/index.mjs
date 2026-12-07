import edwardian from './edwardian.mjs';
import italianate from './italianate.mjs';
import queenAnne from './queen-anne.mjs';
import stick from './stick.mjs';

/** Built-in styles with their default share of a San Francisco block. */
export const victorianStyles = new Map([
  [italianate.id, { style: italianate, weight: 3 }],
  [stick.id, { style: stick, weight: 4 }],
  [queenAnne.id, { style: queenAnne, weight: 3 }],
  [edwardian.id, { style: edwardian, weight: 2 }],
]);

/** Registers an extra style module (`{ id, roof, rules, ... }`) for every map. */
export function registerVictorianStyle(style, weight = 1) {
  if (!style?.id || typeof style.rules !== 'object') throw new Error('A Victorian style needs an id and rules');
  victorianStyles.set(style.id, { style, weight });
}

/**
 * Resolves the styles enabled for a map. `settings` maps a style id to a
 * weight (0 disables a built-in), or to a JSON definition that extends a
 * registered style and overrides its parameters, so a new house type is a
 * settings change: `{ "marina": { "extends": "edwardian", "weight": 2, "bayAngle": 90 } }`.
 */
export function resolveStyles(settings = {}) {
  const styles = new Map([...victorianStyles].map(([id, entry]) => [id, entry]));
  for (const [id, value] of Object.entries(settings)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'number') {
      const entry = styles.get(id);
      if (!entry) throw new Error(`Unknown Victorian style: ${id}`);
      styles.set(id, { ...entry, weight: value });
      continue;
    }
    const { extends: parentId = id, weight = 1, ...overrides } = value;
    const parent = styles.get(parentId) ?? victorianStyles.get(parentId);
    if (!parent) throw new Error(`Victorian style ${id} extends unknown style ${parentId}`);
    styles.set(id, { style: { ...parent.style, ...overrides, id, rules: parent.style.rules }, weight });
  }
  return [...styles.values()].filter(({ weight }) => weight > 0);
}

/** Picks a style for one building from `resolveStyles(settings)`. */
export function pickStyle(roll, settings) {
  const choices = resolveStyles(settings);
  if (!choices.length) throw new Error('No Victorian styles enabled');
  let pick = roll * choices.reduce((sum, { weight }) => sum + weight, 0);
  for (const { style, weight } of choices) if ((pick -= weight) < 0) return style;
  return choices.at(-1).style;
}
