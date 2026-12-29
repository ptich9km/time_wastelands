# dungeon-catalog.js

Client view of `GET /api/dungeons`: fetched once, cached in memory, never duplicated from server data — the server stays the only source.

Exports:
- `loadDungeons()` — single-flight fetch (`cache` + `pending` promise); errors resolve to an empty list, not a rejection.
- `resetDungeonCatalog()` — drops the cache so the next load refetches (after runs that change dungeons).
- `getDungeonDef(catalog, dungeonId)` — lookup.
- `dungeonsAt(catalog, locationId)` — dungeons living in a location.
- `availableDungeons(catalog, locationId, level)` — level-gated filter.
- `dungeonNameKey(catalog, dungeonId)` — i18n key helper.

Used by the location, map, dungeon and result screens; they must call `resetDungeonCatalog()` when server-side dungeon state may have changed (boss spawns, room clears).
