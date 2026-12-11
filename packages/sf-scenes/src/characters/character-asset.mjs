import { createCharacterBehavior } from './behaviors.mjs';
import { ARCHETYPES, BUILDS, HAIR_STYLES, PALETTES } from './catalog.mjs';
import { buildCharacter } from './character.mjs';
import { seededRandom } from './seed.mjs';

const archetypes = Object.keys(ARCHETYPES);
const palettes = Object.values(PALETTES);
const builds = Object.values(BUILDS);

export function seededCharacterOptions(seed, overrides = {}) {
  const random = seededRandom(seed);
  const pick = list => list[Math.floor(random() * list.length)];
  const archetype = pick(archetypes);
  const build = pick(builds);
  const palette = pick(palettes);
  const skin = pick(palettes).skin;
  const hair = pick(palettes).hair;
  const style = pick(HAIR_STYLES);
  const variation = () => 0.94 + random() * 0.12;
  return {
    archetype,
    build: Object.fromEntries(Object.entries(build).map(([key, value]) => [key, value * variation()])),
    hair: style,
    hat: 'none',
    backpack: 'none',
    accessory: 'none',
    ...overrides,
    palette: overrides.palette ?? palette,
    colors: { ...(overrides.palette === undefined && { skin, hair }), ...overrides.colors },
  };
}

export class CharacterAsset {
  #options;
  #behavior;

  constructor(options) {
    this.configure(options);
  }

  get motion() { return this.#behavior.motion; }

  configure({ seed = 0, behavior = 'idle', behaviors, ...overrides } = {}) {
    const options = seededCharacterOptions(seed, overrides);
    const { position = [0, 0], yawDeg = 0 } = options;
    const sample = createCharacterBehavior(behavior, { position, yawDeg, random: seededRandom(`behavior:${seed}`) }, behaviors);
    this.#options = options;
    this.#behavior = sample;
  }

  sample(seconds = 0) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Character time must be finite and nonnegative');
    const { position = [0, 0], yawDeg = 0, pose, poseOverrides } = this.#options;
    const frame = this.#behavior(seconds);
    return {
      position, yawDeg, ...frame, pose: pose ?? frame.pose,
      poseOverrides: { ...frame.poseOverrides, ...poseOverrides },
    };
  }

  modelAt(seconds = 0, sampleHeight, rigged = false) {
    const frame = this.sample(seconds);
    return buildCharacter({ ...this.#options, ...frame,
      baseY: frame.baseY ?? this.#options.baseY ?? sampleHeight?.(...frame.position) ?? 0,
    }, rigged);
  }
}
