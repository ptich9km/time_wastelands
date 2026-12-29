# strategy.ts

Two-level living world (v0.46). The strategic layer owns faction resources, location control, garrisons and diplomacy for the whole map — deliberately aggregate (no per-bullet or per-agent detail). The local layer is materialized only around the player's bubble.

## Exports
- Constants: `STRATEGY_TICK_MS = 5 min`, `STRATEGY_MAX_CATCHUP = 96`, internal caps (army cap 80, commitment threshold 40).
- `bubbleForLocation(db, gameData, location, radius?)` — locations skipped by OOS dice because the local game owns them.
- `ensureStrategySeeded(db, gameData)` — first-run seeding of faction/location/relation rows.
- `shouldCommitAttack(military, defense, allyAttack?)` — commitment rule: never below 10, always above 40, else defense <= military*0.75 + ally.
- `ensureStrategyTick(db, gameData, now, rng?, bubble?)` — lazy tick: catch-up of missed 5-min steps (deterministic mulberry32 seeded per tick), war target pick, power roll, controller change, feed events.
- `getStrategySnapshot(db, gameData, visible?)` — factions/relations/locations with name keys for the UI.

## Gotchas
- Tick timestamp in `meta` (`strategy_tick_at`); catch-up is bounded — long pauses compress, they do not simulate everything.
- Bubble locations are excluded so player-visible fights never get resolved off-screen.
