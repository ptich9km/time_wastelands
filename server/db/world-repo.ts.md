# server/db/world-repo.ts

Purpose and role: Stage 3 — `world_state` rows (fog of war originally, now
lazy per-location respawn/visit tracking) plus map visibility helpers.

## Exports

- `interface WorldState { locationId, respawnAt, lastVisitedAt }`.
- `getWorldState(db, locationId)` — null when never touched.
- `markVisited(db, locationId)` — upsert, sets both `respawn_at` (now) and
  `last_visited_at` (now).
- `markRespawn(db, locationId, minutes)` — after a battle, mobs respawn at
  now + minutes; stored as an ISO string so comparisons are
  timezone-independent (SQLite `datetime('now')` values are also compared —
  readers normalize).
- `openNeighbors(db, locationId, world)` — INSERT OR IGNORE rows for every
  connection target with `last_visited_at = NULL` (revealed but unvisited).
- `getVisitedLocations(db): Set<string>` — rows with a non-null
  `last_visited_at`.
- `getVisibleLocations(_db, world, _characterLocationId)` — v0.13: the map
  is open, every location is visible; arguments kept for signature
  compatibility. `visited` still drives map legend and quest logic.
- `cleanupWorldState(db, world): number` — deletes rows for locations no
  longer in world.json (data pipeline maintenance).

## Gotchas

- One row per location, no character scoping — world state is shared across
  all players (LAN co-op).
- `markVisited` sets a fresh respawn time as a side effect: entering a
  location effectively resets its mob timer.
