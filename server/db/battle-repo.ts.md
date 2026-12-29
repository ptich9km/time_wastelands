# server/db/battle-repo.ts

Purpose and role: Stage 5a — serialization of `BattleState` into SQLite
(`battle_sessions` + `battle_log`). `state_json` never contains the log; the
log is append-only in `battle_log` and reassembled on load.

## Exports

- `createBattle(db, state)` — insert session + all log entries in one
  transaction, scoped to `activeCharacterId(db)`.
- `getBattle(db, id): BattleState | null` — parses `state_json`, appends the
  log rows, validates through `BattleStateSchema.parse`.
- `updateBattleState(db, state)` — rewrites `state_json`/status/updated_at;
  inserts only log entries beyond the already-saved count
  (`state.log.slice(savedCount)`) — callers pass the full log.
- `appendLog(db, battleId, entries)` — standalone log append.
- `getActiveBattleForCharacter(db)` — by `character_id` + status 'active'.
- `listActiveBattles(db)` / `listActiveBattlesInLocation(db, locationId)` /
  `getActiveBattleInLocation` — v0.6-LAN presence/join support; location
  filtering is in-memory on `state.context.locationId`.
- `getActiveBattleForParticipant(db, characterId)` — host OR joined player
  (matches `participants[].refId` as string).
- `markFinished(db, id, result)` — patches the stored JSON
  (status/result/phase) and the column.
- `getSyncStatus(db, id): BattleSyncStatus | null` — reads `synced_at` and
  `rewards_json`; understands both the legacy plain `BattleRewards` shape and
  the v0.6-LAN `{ hostCharacterId, byCharacterId }` envelope (host entry is
  also exposed as `rewards` for old callers).
- `markSynced(db, id, rewards: StoredBattleRewards)`.

## Gotchas

- `backfillZoneHp` (v0.2-A1): battles saved before zone HP existed get
  `zoneHp` derived from hpMax on load; torso uses the saved current HP.
- Rewards JSON parse failures degrade to nulls, never throw.
