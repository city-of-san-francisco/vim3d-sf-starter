import { SELF_DRIVING_CARS, STREET_CARS } from './catalog.mjs';
import { createCarSuspension } from './car-suspension.mjs';
import { buildVehicle } from './vehicle.mjs';

export const CAR_TYPES = [...STREET_CARS, ...SELF_DRIVING_CARS];
export const PLAYER_CAR = {
  type: 'coastal-convertible', occupants: true, surfboard: true,
};

export function carDriverEye({ body, rideHeightM, scale }) {
  if (body.windows === 'open') return;
  if (body.driverEye) {
    const [x, y, z] = body.driverEye;
    return [x * scale, (y + rideHeightM) * scale, z * scale];
  }
  const eyeLevel = 0.76;
  const { frontBase, frontTop } = body.cabin;
  const windshieldZ = (frontBase + (frontTop - frontBase) * eyeLevel - 0.5) * body.lengthM;
  return [
    body.widthM * 0.22 * scale,
    (body.beltM + (body.heightM - body.beltM) * eyeLevel + rideHeightM) * scale,
    (windshieldZ + 0.2) * scale,
  ];
}

export class CarAsset {
  #options;
  #model;
  #doors;

  constructor(options, { doors = false } = {}) {
    this.#doors = doors;
    this.configure(options);
  }

  get model() { return this.#model; }
  get options() { return { ...this.#options }; }

  createSuspension() {
    const { suspension, scale } = this.#model.spec;
    return createCarSuspension(suspension, scale);
  }

  configure({ type = this.#options?.type ?? 'sunset-sedan', color, ...overrides } = {}, { replace = false } = {}) {
    if (!CAR_TYPES.includes(type)) throw new Error(`Unknown car asset type: ${type}`);
    const old = !replace && this.#options?.type === type ? this.#options : {};
    const resetPaint = color === null;
    const paint = resetPaint ? undefined : color ?? old.color;
    const options = { ...old, ...overrides, type, color: paint };
    const { type: archetype, color: _, ...custom } = options;
    const colors = { ...custom.colors };
    if (paint !== undefined) {
      const paletteColor = channel => Math.round(parseInt(paint.slice(channel, channel + 2), 16) * 0.62)
        .toString(16).padStart(2, '0');
      if (typeof paint !== 'string' || !/^#[0-9a-f]{6}$/i.test(paint)) throw new Error('Car color must be a hex color');
      colors.paint = paint;
      colors.paintShade = `#${[1, 3, 5].map(paletteColor).join('')}`;
    }
    const model = buildVehicle({ ...custom, archetype, colors, doors: this.#doors });
    if (model.spec.body.kind !== 'car') throw new Error('Car asset requires a car body');
    this.#options = options;
    this.#model = model;
    return model;
  }
}

export function carLabel(type) {
  if (type === 'waymo-i-pace') return 'Waymo I-Pace';
  if (type === 'delorean-dmc-12') return 'DeLorean DMC-12';
  if (type === 'illuminate-sprinter') return 'Illuminate Sprinter';
  return type.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
}
