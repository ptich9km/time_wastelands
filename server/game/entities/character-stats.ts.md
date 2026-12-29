# character-stats.ts

Single loader for effective character stats. Every server rule that checks or displays STR/AGI/INT/END/PER/INTEL must use it instead of the raw DB row, so gear, armor-set and food bonuses are never ignored.

## Exports
- `CharacterStatsSource` — minimal game-data shape (items + armorSets).
- `CharacterStatsView` — `{ stats, statBreakdown, gear, setBonuses, foodBuff }`.
- `getCharacterStatsView(db, character, gameData, now)` — aggregates equipped-item bonuses (`equippedStatBonuses`), set bonuses, active food buff, then merges into `computeEffectiveStatTotals`.

## Gotchas
- `now` matters: food buffs expire lazily by timestamp (lazy world tick, no background job).
- Stat requirements in shops (`canBuy`) and perks accept `effectiveStats` from this view so gear counts toward requirements.
