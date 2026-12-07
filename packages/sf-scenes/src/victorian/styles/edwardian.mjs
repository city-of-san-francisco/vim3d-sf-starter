import { bayPlan, box } from '../grammar.mjs';
import { bay } from './base.mjs';

/** 1900s-1910s Edwardian: garage at street level, a shallow rounded-off bay and a plain flat cornice. */
export default {
  id: 'edwardian',
  roof: 'flat',
  garage: true,
  bayAngle: 60,
  hood: 'flat',
  rules: {
    Bay({ u, width }, context) {
      return bay(bayPlan(u, width, Math.min(0.7, width * 0.24), context.style.bayAngle), context, { above: 0.6 });
    },
    Top({ l, r }, { frontTop }) {
      return [
        box('trim', l - 0.03, r + 0.03, 0, 0.5, frontTop - 0.3, 0.3),
        box('accent', l + 0.02, r - 0.02, 0, 0.3, frontTop - 0.52, 0.22),
      ];
    },
  },
};
