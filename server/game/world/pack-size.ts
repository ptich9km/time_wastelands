// v1.89: random opponent pack size for solo events and interesting places
// (world activities, location POIs). The old behaviour spawned a fixed 1-3
// pack; now the size is a weighted roll of 1-16 where 1-3 is the common band
// and 16 is the rare top of the scale.

export const EVENT_PACK_MIN = 1;
export const EVENT_PACK_MAX = 16;
/** Sizes 1..EVENT_PACK_COMMON_BAND come from the reliable common band. */
export const EVENT_PACK_COMMON_BAND = 3;
/** Chance that the roll lands in the common 1-3 band. */
export const EVENT_PACK_COMMON_CHANCE = 0.6;

export function rollEventPackSize(rng: () => number): number {
  if (rng() < EVENT_PACK_COMMON_CHANCE) {
    return EVENT_PACK_MIN + Math.floor(rng() * EVENT_PACK_COMMON_BAND);
  }
  // Rare band 4..16, weight (EVENT_PACK_MAX + 1 - n): 4 is the most likely,
  // 16 the least. Total weight = 13 + 12 + ... + 1 = 91.
  let roll = rng() * 91;
  for (let n = 4; n <= EVENT_PACK_MAX; n += 1) {
    roll -= EVENT_PACK_MAX + 1 - n;
    if (roll < 0) return n;
  }
  return EVENT_PACK_MAX;
}
