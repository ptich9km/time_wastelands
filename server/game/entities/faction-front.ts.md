# faction-front.ts

Front tokens (v0.31) — the only currency for faction one-shot weapon blueprints above tier 2 — and faction heat.

## Exports
- `GAME_DAY_MS = 15 * 60 * 1000` (one game day = one shop restock window).
- `addFrontTokens(db, factionId, amount)`, `getFrontTokens(db)`, `spendFrontTokens(db, factionId, amount)` — token wallet per faction; spend is transactional and returns false when unaffordable.
- `addHeat(db, factionId, amount)`, `getHeat(db, now)` — heat with lazy decay of one point per game day (computed on read, no background job).
- `heatPackSize(heat)` — patrol pack size scales with heat.
- `heatEncounterChance(base, totalHeat)` — road encounter chance scales with total heat.

## Gotchas
- All rows are keyed by `activeCharacterId(db)` (AsyncLocalStorage), not an explicit parameter.
