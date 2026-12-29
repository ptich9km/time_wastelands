# dungeons.ts

Zod schemas for data/dungeons.json (v0.2-C2a): classic dungeons
and generated mine graphs. References to locations/mobs/items are
NOT checked here — the loader uses `createDungeonsFileSchema`.

Exports:
- `DungeonRoomSchema` — type (`combat/boss/safe`), mobIds, i18n
  name, optional `guaranteedLoot` (boss rooms only), `depth`,
  `neighbors` (cell graph for mines), packSize, TZ-style
  number/gridX/gridY for the map renderer.
- `DungeonMineConfigSchema` — depth scaling (levelPerDepth,
  hp/damage/stat per level), crateChance + weighted `crateLoot`,
  optional `boss` (spawned dynamically into an eligible cell by
  the GM event, persists until killed).
- `DungeonSchema` — structural invariants:
  - kind=mine: entrance room is safe, every cell reachable from
    index 0 (BFS in `reachableRooms`), safe cells have no mobs,
    combat cells require mobs, all neighbor links symmetric.
  - classic: no mine block, no safe rooms, last room is boss.
- `DungeonsFileSchema` — unique ids.
- `createDungeonsFileSchema(refs)` — checks location/mob/item ids.
- Types `Dungeon`, `DungeonsFile`, `DungeonRoom`,
  `DungeonMineConfig`, etc.
