# server/db/player-stats-repo.ts

Purpose and role: v0.96 battle counters for the server leaderboard
(`player_stats`), plus v1.76 visited-location tracking for world achievements
(`character_visits`).

## Exports

- `interface PlayerStats` — kills/deaths, pvpKills/pvpDeaths,
  battlesWon/battlesLost, bossKills (v1.76, mobs tagged boss_candidate),
  updatedAt.
- `getPlayerStats(db, characterId): PlayerStats` — zeroed object when no row.
- `recordBattleStats(db, characterId, delta, now?)` — increments via
  upsert; all deltas floored at 0 and integer-truncated; an all-zero delta is
  a no-op (no row, no timestamp bump).
- `recordCharacterVisit(db, characterId, locationId)` — INSERT OR IGNORE,
  first visit only.
- `countCharacterVisits(db, characterId): number`.

## Gotchas

- Explicit characterId arguments (battle sync writes for every participant),
  not the request context.
- The repo never decrements — deaths/losses are recorded as their own
  counters.
