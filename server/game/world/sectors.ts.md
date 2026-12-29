# sectors.ts

Sector summaries for the map/UI (v0.51): a sector's level range is derived from its member locations, never stored twice in data files.

## Exports
- `SectorSummary = Sector & { levelRange }`.
- `sectorSummaries(gameData)` — min/max over `sectors.assignments` member locations; empty sectors default to [1, 1].

## Gotchas
- Pure projection over validated data — no DB access.
