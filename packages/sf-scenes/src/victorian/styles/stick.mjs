import { bayPlan, box, profile } from '../grammar.mjs';
import { bay, brackets } from './base.mjs';

/** 1880s Stick-Eastlake: square bays, vertical stick trim, a false gable over the bay on a bracketed cornice. */
export default {
  id: 'stick',
  roof: 'flat',
  bayAngle: 90,
  hood: 'flat',
  rules: {
    Bay({ u, width }, context) {
      return bay(bayPlan(u, width, Math.min(0.85, width * 0.28), context.style.bayAngle), context);
    },
    Frontage(symbol, context) {
      const { l, r } = symbol;
      const sticks = [0.25, 0.5, 0.75].map(t => l + (r - l) * t);
      return [
        ...context.base_rules.Frontage(symbol, context),
        ...sticks.map(u => box('trim', u - 0.05, u + 0.05, 0, 0.1, context.podiumTop, context.eaves - context.podiumTop)),
      ];
    },
    Top({ l, r, bayU, bayWidth }, { frontTop }) {
      const half = bayWidth / 2 + 0.25, peak = Math.min(1.3, half * 0.6), line = frontTop - peak - 0.15;
      return [
        box('trim', l - 0.04, r + 0.04, 0, 0.6, line - 0.4, 0.4),
        ...brackets(l, r, line - 0.8, 0.5, 1.2),
        profile('body', [[bayU - half, line], [bayU + half, line], [bayU, line + peak]], 0.02, 0.5),
        profile('trim', [[bayU - half - 0.15, line], [bayU - half, line], [bayU, line + peak],
          [bayU + half, line], [bayU + half + 0.15, line], [bayU, line + peak + 0.15]], 0.5, 0.62),
      ];
    },
  },
};
