import { box, polygonPlan, prism, profile } from '../grammar.mjs';
import { bay } from './base.mjs';

/**
 * 1880s-1890s Queen Anne: a pitched roof with a projecting front gable,
 * shingled pediment, and on some lots a round corner tower with a
 * witch's-hat roof in place of the bay.
 */
export default {
  id: 'queen-anne',
  roof: 'pitched',
  bayAngle: 50,
  hood: 'flat',
  rules: {
    Bay(symbol, context) {
      if (!symbol.lot.tower) return context.base_rules.Bay(symbol, context);
      const radius = Math.min(1.55, symbol.width / 2);
      const ring = polygonPlan(symbol.u, radius * 0.55, radius, 8).map(([u, v]) => [u, Math.max(v, 0)]);
      // Start the ring at the edge flattened against the facade: `bay` treats edge 0 as the wall.
      const wall = ring.findIndex(([, v], i) => v === 0 && ring[(i + 1) % ring.length][1] === 0);
      const tower = [...ring.slice(wall), ...ring.slice(0, wall)];
      const roofBase = context.eaves + 0.28;
      return [
        ...bay(tower, { ...context, eaves: context.eaves + 0.3 }, { cap: 0.15 }),
        prism('roof', tower, roofBase, context.frontTop - roofBase, { taper: 0 }),
      ];
    },
    Top({ l, r, lot }, { eaves, frontTop }) {
      const mid = (l + r) / 2, peak = frontTop - 0.28, depth = lot.tower ? 0.4 : 0.95;
      const inset = 0.25, panel = (peak - eaves) * 0.55;
      return [
        box('trim', l, r, 0, depth + 0.1, eaves - 0.3, 0.3),
        profile('body', [[l, eaves], [r, eaves], [mid, peak]], 0, depth),
        profile('accent', [[l + inset * 3, eaves + 0.25], [r - inset * 3, eaves + 0.25], [mid, eaves + 0.25 + panel]],
          depth, depth + 0.05),
        profile('trim', [[l - 0.25, eaves - 0.1], [l, eaves - 0.1], [mid, peak], [r, eaves - 0.1], [r + 0.25, eaves - 0.1],
          [mid, peak + 0.28]], depth, depth + 0.14),
      ];
    },
  },
};
