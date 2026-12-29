# reward.ts

Rewards for solving a parental-control mini-game.

## Exports
- `PC_TASK_XP = 50` — deliberately small next to battle XP: repeatable on demand, so it must not become the main levelling route.
- `ParentalExperience { xp, levelUp, newLevel, moneyConverted }`, `ParentalReward { resources, item, overflow }`.
- `grantParentalReward(db, items, characterLevel, rng?)` — 2 distinct base resources (2-4 units each) plus a roll: ~2% weapon or 10% armor, picked from the pool whose level gate is closest to the character level (exact matches first); capacity-checked via `canFitEntries`, `overflow` flags a skipped item.
- `grantParentalExperience(params)` — applies XP through `applyLevelUp` with perk/profession bonuses; at the level cap the XP converts to army tags (v1.49 rule).

## Gotchas
- Level gating uses `item.requirements.level` (the character gate), never `item.level` (the tier).
