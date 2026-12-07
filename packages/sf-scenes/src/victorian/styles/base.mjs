import { bayPlan, box, faceWalls, offsetRing, opening, prism, storeyRows, wall } from '../grammar.mjs';

export const STEP_RISE = 0.18, STEP_RUN = 0.28;

/** Bay body, storey bands, framed windows and a bracketed cap for any plan ring. */
export function bay(ring, context, { above = 0.3, cap = 0.12 } = {}) {
  const top = context.eaves - above;
  const rows = storeyRows(context, context.podiumTop, top - 0.2);
  const shapes = faceWalls(ring, context.podiumTop, top, rows, { windowWidth: context.windowWidth?.bay ?? 1 });
  for (let y = context.podiumTop + context.floorHeight; y < top - 0.5; y += context.floorHeight) {
    shapes.push(prism('trim', offsetRing(ring, 0.05), y - 0.09, 0.18, { skip: i => i === 0 }));
  }
  shapes.push(prism('trim', offsetRing(ring, 0.06), context.podiumTop - 0.16, 0.16, { skip: i => i === 0 }));
  shapes.push(prism('trim', offsetRing(ring, cap), top, 0.28, { skip: i => i === 0 }));
  return shapes;
}

/** A tall sash window opening, centred on `u` in the front wall, with an optional hood. */
export function sash(u, y, height, hood, width = 0.95) {
  const half = width / 2;
  const shapes = [opening(u - half, u + half, y, y + height)];
  if (hood === 'pediment') shapes.push(box('accent', u - half - 0.22, u + half + 0.22, 0, 0.3, y + height + 0.12, 0.26));
  if (hood === 'flat') shapes.push(box('trim', u - half - 0.18, u + half + 0.18, 0, 0.22, y + height + 0.12, 0.14));
  return shapes;
}

/**
 * Rules shared by every San Francisco Victorian. A style module overrides
 * any of them; `Bay` and `Top` are the ones that tell the styles apart.
 */
export const baseRules = {
  Building({ lots }, context) {
    return lots.map((lot, index) => ({ s: 'Lot', ...lot, index }));
  },

  Lot(lot, context) {
    const { l, r } = lot;
    const width = r - l;
    const side = lot.mirror ? -1 : 1;
    const bayWidth = Math.min(3.3, width * 0.44);
    const bayU = (l + r) / 2 - side * (width / 2 - bayWidth / 2 - 0.3);
    const doorU = (l + r) / 2 + side * (width / 2 - 1.05);
    return [
      { s: 'Frontage', l, r },
      { s: 'Bay', u: bayU, width: bayWidth, lot },
      { s: context.garage ? 'Garage' : 'Stoop', u: doorU, lot },
      { s: 'Openings', u: doorU, lot },
      { s: 'Top', l, r, bayU, bayWidth, lot },
    ];
  },

  Frontage({ l, r }, context) {
    const { base, frontTop, podiumTop, eaves } = context;
    const top = context.style.roof === 'pitched' ? eaves : frontTop;
    return [
      wall('body', [l, 0], [r, 0], [0, 1], base, top, [], { front: true }),
      box('trim', l + 0.02, l + 0.2, 0, 0.13, base, eaves - base),
      box('trim', r - 0.2, r - 0.02, 0, 0.13, base, eaves - base),
      { ...box('trim', l + 0.02, r - 0.02, 0, 0.14, podiumTop - 0.14, 0.14), beltCourse: true },
    ];
  },

  Bay({ u, width }, context) {
    return bay(bayPlan(u, width, Math.min(0.9, width * 0.3), context.style.bayAngle ?? 45), context);
  },

  Stoop({ u }, context) {
    const { base, podiumTop } = context;
    const steps = Math.max(1, Math.min(9, Math.round((podiumTop - base) / STEP_RISE)));
    const rise = (podiumTop - base) / steps;
    const shapes = Array.from({ length: steps }, (_, i) =>
      box('trim', u - 0.75, u + 0.75, 0, 0.06 + STEP_RUN * (steps - i), base + i * rise, rise));
    shapes.push(...door(u, podiumTop, context));
    return shapes;
  },

  Garage({ u, lot }, context) {
    const { base, podiumTop } = context;
    const garageU = (lot.l + lot.r) / 2 + (u - (lot.l + lot.r) / 2) * -0.25;
    return [
      box('trim', garageU - 1.45, garageU + 1.45, 0, 0.14, base, Math.min(2.6, podiumTop - base - 0.1)),
      box('accent', garageU - 1.3, garageU + 1.3, 0, 0.18, base, Math.min(2.4, podiumTop - base - 0.25)),
    ];
  },

  Openings({ u, lot }, context) {
    const rows = storeyRows(context, context.podiumTop + context.floorHeight * 0.9, context.eaves - 0.3);
    // Keep the window, its frame and hood inside the lot's front wall.
    const room = 2 * (Math.min(u - lot.l, lot.r - u) - 0.25);
    const width = Math.min(context.windowWidth?.front ?? 0.95, room);
    return width > 0.3 ? rows.flatMap(({ y, height }) => sash(u, y, height, context.style.hood, width)) : [];
  },

  Top({ l, r }, context) {
    const { frontTop } = context;
    return [box('trim', l, r, 0, 0.45, frontTop - 0.35, 0.35)];
  },
};

/** Paneled door, frame and transom light at the top of the stoop, with an optional entry hood. */
export function door(u, y, context) {
  const shapes = [
    box('trim', u - 0.68, u + 0.68, 0, 0.13, y, 2.85),
    box('accent', u - 0.5, u + 0.5, 0, 0.16, y, 2.25),
    box('windows', u - 0.45, u + 0.45, 0, 0.16, y + 2.33, 0.42),
  ];
  if (context.style.portico) {
    shapes.push(box('trim', u - 0.85, u + 0.85, 0, 0.8, y + 2.85, 0.24));
    shapes.push(box('trim', u - 0.82, u - 0.66, 0.62, 0.78, y, 2.85));
    shapes.push(box('trim', u + 0.66, u + 0.82, 0.62, 0.78, y, 2.85));
  }
  return shapes;
}

/** Evenly spaced brackets under a cornice line. */
export function brackets(l, r, y, depth, spacing = 0.95) {
  const count = Math.max(2, Math.round((r - l) / spacing));
  return Array.from({ length: count }, (_, i) => {
    const u = l + 0.2 + (r - l - 0.4) * i / (count - 1);
    return box('accent', u - 0.08, u + 0.08, 0, depth, y, 0.42);
  });
}
