# blockades.ts

Fixed world blockades (v0.11): intel is global for the whole save — a blockade once seen is known to every character; a victory clears it permanently.

## Exports
- `BlockadeStatus` = 'unknown' | 'mobs' | 'safe'.
- `blockadeForLocation(file, locationId)` — data lookup.
- `getBlockadeStatus(db, blockadeId)` — reads `blockade_intel`, default 'unknown'.
- `markBlockadeSeen(db, blockadeId)` — upsert to 'mobs' (never downgrades a 'safe').
- `markBlockadeCleared(db, blockadeId)` — upsert to 'safe' with `cleared_at`.

## Gotchas
- One shared intel table, not per-character: deliberate global knowledge.
