# expeditions.ts

Procedural expeditions (v0.63). Offers are deterministic per character, location and 6-hour window: a refresh redisplays the same runs instead of rerolling. Pure module — the API creates the run row and starts battles.

## Exports
- `EXPEDITION_WINDOW_MS = 6 h`, `EXPEDITION_MIN_DANGER = 10`; `ExpeditionOffer`, `ExpeditionOfferView`.
- `expeditionWindow(now)`, `rollExpeditionOffers(params)` — seeded (hash + mulberry32) offer generation.
- `combineEffects(modifiers)` — aggregate `ExpeditionEffect` (extraMobs sums, levelBonus max, elite/golden first flags, money multiplier product).
- `expeditionRewardMoney(params)`, `serializeExpeditionOffer`, `expeditionsModifierViews`, `findExpeditionOffer`, `expeditionModifiers`.
- `pickExpeditionMobs(params)` — per-room mob selection with modifiers applied; `runRoom(cleared)` — next room index.

## Gotchas
- Leaving an expedition counts as a failed run (same rule as missions/dungeons); rewards pay through battle sync.
