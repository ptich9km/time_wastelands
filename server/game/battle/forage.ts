// v0.70: wild forage patches on the battlefield. Gathering is a normal AP
// action (like opening a mine crate) and grants the resource immediately.
// v1.14: besides mushrooms and herbs a battlefield can spawn a wood bundle.

import type { BattleState, HexCoord } from './state';
import { hexKey } from './hex';

function blockedForageHexes(state: BattleState): Set<string> {
  const blocked = new Set<string>();
  for (const participant of state.participants) blocked.add(hexKey(participant.hex));
  for (const obstacle of state.map.obstacles) blocked.add(hexKey(obstacle.hex));
  for (const crate of state.crates ?? []) blocked.add(hexKey(crate.hex));
  return blocked;
}

export function pickForageHex(
  state: BattleState,
  rng: () => number,
  taken: Set<string> = blockedForageHexes(state),
): HexCoord | null {
  const candidates: HexCoord[] = [];
  for (let q = 0; q < state.map.width; q += 1) {
    for (let r = 0; r < state.map.height; r += 1) {
      if (!taken.has(`${q},${r}`)) candidates.push({ q, r });
    }
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)] ?? candidates[0];
}

/**
 * Spawns 1-2 mushroom patches on free hexes. Forest/swamp fields can get two,
 * other battlefields one; the caller decides whether the fight is outdoors.
 */
export function rollBattleForage(
  state: BattleState,
  rng: () => number,
  count = 1,
): number {
  const taken = blockedForageHexes(state);
  const forageables = [...(state.forageables ?? [])];
  const wanted = Math.max(1, Math.min(2, count));
  for (let i = 0; i < wanted; i += 1) {
    const hex = pickForageHex(state, rng, taken);
    if (!hex) break;
    taken.add(hexKey(hex));
    const itemRoll = rng();
    const itemId =
      itemRoll < 0.45 ? 'wild_mushroom' : itemRoll < 0.85 ? 'wood' : 'wild_herbs';
    const qty =
      itemId === 'wood'
        ? rng() < 0.35
          ? 3
          : 2
        : rng() < 0.25
          ? 2
          : 1;
    forageables.push({
      id: `forage_${forageables.length + 1}`,
      hex,
      itemId,
      qty,
      gathered: false,
    });
  }
  if (forageables.length > 0) state.forageables = forageables;
  return forageables.length;
}
