# poi.ts

Procedural points of interest on ordinary locations (v0.21): first read materializes a small per-character set; searching pays loot or starts an ambush, outcome hidden until searched.

## Exports
- `PoiKind` ('cache' | 'ambush'), `PoiStatus`, `LocationPoi` (loot/mobIds/packSize pre-rolled and stored).
- `ensureLocationPois(params)` — lazy materialization: terrain-matched site pools (`SITE_POOLS`, `DEFAULT_SITES`), desired count by location, 10-minute refresh after a search; POIs whose site no longer fits the terrain (old saves) are retired and replaced immediately.
- `grantCachePoi(db, ...)` — cache payoff (used also by interlude effects).
- `getPoi`, `markPoiSearched(db, poiId)` — resolution.

## Gotchas
- Rows are per character (`character_id`); loot/mob lists are generated up front so the outcome cannot be re-rolled by re-reading.
- Ambush pack size uses `rollEventPackSize`.
