# spawn.ts

Mob spawn / encounter rolls for world travel (Stage 7).

## Exports
- `randInt(min, max, rng)`.
- `packSizeForLevel(config, level)` — min/max band from `SpawnConfig`.
- `EncounterRoll`, `rollEncounter(params)` — weighted pick from the location spawn table (level-band filtered), group-aware mixed-pack candidates (same tag family, level within 2), elite/golden rolls from config, respawn bookkeeping via `world_state` timestamps parsed as UTC (SQLite datetime has no TZ marker).
- `applyElite(mob, isElite)`, `applyGolden(...)` — mob multipliers, HP normalized through `withNpcHp` (player stat system).

## Gotchas
- Host-TZ-independent time parsing is deliberate; golden spawn config comes from `spawnConfigGolden`.
