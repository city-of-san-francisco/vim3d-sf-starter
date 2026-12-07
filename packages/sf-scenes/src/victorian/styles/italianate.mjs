import { box } from '../grammar.mjs';
import { brackets } from './base.mjs';

/** 1860s-1870s: slanted bays, flat roof behind a false front, deep bracketed cornice, columned entry. */
export default {
  id: 'italianate',
  roof: 'flat',
  bayAngle: 45,
  hood: 'pediment',
  portico: true,
  rules: {
    Top({ l, r }, { frontTop }) {
      return [
        box('trim', l - 0.05, r + 0.05, 0, 0.72, frontTop - 0.42, 0.42),
        box('body', l + 0.02, r - 0.02, 0, 0.12, frontTop - 1.05, 0.63),
        ...brackets(l, r, frontTop - 0.84, 0.62),
      ];
    },
  },
};
