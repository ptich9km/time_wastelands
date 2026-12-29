# food-buffs.ts

Persistent cooked-food buffs (v0.70). One row per character: eating another dish overwrites it — two food buffs can never stack. Buff ticks in real time, expires lazily on read.

## Exports
- `FoodBuffRow`, `ActiveFoodBuff` (adds nameKey/icon/remainingSeconds), `FoodBuffBonuses { active, stats, hpFlat, apFlat }`.
- `clearExpiredFoodBuff(db, characterId, now)` — deletes expired rows; safe on every read.
- `getFoodBuffRow(db, characterId, now)` — the single stored buff or null; corrupt `stats_json` degrades to no buff.
- `toActiveFoodBuff(row, item, now)` — view shaping.
- `applyFoodBuff(db, characterId, item, ...)` — replaces the row on eating.
- `getFoodBuffBonuses(db, characterId, items, now)` — aggregated stat/flat bonuses for the character sheet.

## Gotchas
- Stored in `character_buffs` with `kind = 'food'`; expiry by timestamp is part of the lazy-tick design.
