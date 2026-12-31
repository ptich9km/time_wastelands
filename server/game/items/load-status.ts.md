# load-status.ts

Shared character load calculation (v0.95): inventory screen and world travel encounters must agree on when heavy gear becomes a weight debuff.

## Exports
- `CharacterLoadStatus { usedWeight, maxWeight, loadRatio, apPenalty, overweight }`.
- `getCharacterLoadStatus(db, gameData, character, now)` — sums `inventoryWeight`, applies profession `carryCapacityMult` and the backpack's `capacityKg`/`loadReduction`, then `loadApPenalty`; `overweight` = penalty active.

## Gotchas
- Uses `getCharacterStatsView` (effective STR) and takes `now` for lazily-expiring food buffs.
- The battle AP penalty uses the same function — do not duplicate the 50% threshold.

v1.98: gameData now requires perks; the carry capacity multiplies in
getCharacterPerkBonuses().carryCapacityMult alongside the profession bonus.
