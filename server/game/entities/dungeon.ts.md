# dungeon.ts

Dungeon run rules (v0.2-C2a): entering, room progression, completion, retreat. No combat logic — the API starts a normal battle per room and battle sync advances the run after victory.

## Exports
- `DungeonRun` (status, currentRoom, clearedRooms for mine cells, bossKilled/bossLoot), `DungeonError`, `DungeonCompletionRewards`.
- `getDungeon`, `getRunById`, `getActiveRun(db)`, `getLatestRun(db)` — run lookup; character id from AsyncLocalStorage context.
- `canEnter`, `enterDungeon` — level/location gates, rejects an active battle or another active run.
- `exitDungeon`, `markDungeonRoomCleared`, `markDungeonBossKilled`, `retreatDungeon`, `moveDungeonRoom`, `completeDungeon` — progression and settlement; completion rolls loot through `canFitEntries`/`isUniqueItem`.
- `isDungeonBattle(state)` — tags a battle state as a dungeon room fight.

## Gotchas
- `cleared_json` / `boss_loot_json` are parsed defensively; corrupt rows degrade to empty, never throw.
- Classic linear dungeons leave clearedRooms/boss fields empty; mine bosses reuse the same run row.
