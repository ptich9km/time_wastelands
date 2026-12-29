# respec.ts

Paid stat/perk respec (v1.49).

## Exports
- `RespecMode` = 'stats' | 'perks'; `RespecError`; `RESPEC_COST_PER_LEVEL = 50`; `respecCost(level)`.
- `RespecResult { character, cost, refunded }`.
- `respecCharacter(db, mode, perks, professions)` — transactional. Stats mode: refunds all points above the creation baseline (`CREATION_POINTS`) into `stat_points` and resets to `START_STATS`. Perks mode: removes manually taken perk rows and refunds their points; `autoGranted` perks (military ranks, etc.) stay.

## Gotchas
- Both modes re-run derived HP/AP math with current perk/profession bonuses before recalculating.
- Cost is a flat 50/level money sink; no partial refunds.
