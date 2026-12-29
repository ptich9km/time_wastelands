# server/db/siege-repo.ts

Purpose and role: v1.72 city siege runs (`siege_runs`) — a short room chain
like a mission, but fought against a captured city. The defending roster is
rebuilt from the run plus the location's population on every action; this
repo stores only run progress.

## Exports

- Types: `SiegeRunStatus = 'active' | 'completed' | 'failed'`, `SiegeRun`
  (characterId, locationId, controllerId — the faction that holds the city,
  currentRoom, rooms, status, createdAt).
- `getSiegeRunById(db, id)`.
- `getActiveSiegeRun(db): SiegeRun | null` — the active run of the active
  character (context-scoped).
- `insertSiegeRun(db, { characterId, locationId, controllerId, rooms })` —
  starts at room 0; throws if the re-read fails.
- `advanceSiegeRoom(db, runId)` — increments `current_room` while active.
- `finishSiegeRun(db, runId, 'completed' | 'failed')` — active-only guard.

## Gotchas

- Room completion vs `rooms` is decided by the caller; the repo does not
  auto-finish when the last room is cleared.
- Combat state lives in `battle_sessions`, not here.
