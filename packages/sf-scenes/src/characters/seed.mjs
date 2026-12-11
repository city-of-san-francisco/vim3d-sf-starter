import { random } from '../victorian/grammar.mjs';

export function seededRandom(seed) {
  let hash = 2166136261;
  for (const letter of String(seed)) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  return random(hash);
}
