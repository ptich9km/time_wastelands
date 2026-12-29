# dungeon.js

Dungeon screen: entry state, room progress, next room and exit. Never resolves combat itself — "next room" asks the server, which starts a normal battle (the client opens battle-map). Run progress comes straight from `GET /api/dungeon/current`; the server advances the run inside `syncAfterBattle`, so no client-side hint is kept.

- `renderDungeon(container, options)` — async; loads current run, character, dungeon battle and the catalog in parallel. Options: `onLocation(locationId?)`, `onResult(result)`, `onCharacter()`, `onBattle(battleId, dungeonId)`.
- `DUNGEON_ERRORS` / `dungeonErrorText(code)` — exported error-code set → `ui.dungeon.error.<code>` (shared with the dungeon hotspots on the location screen).

Layouts: linear dungeons render a room card strip (passed/current/future/boss); mines (`kind === 'mine'`) render a grid map from `dungeon.rooms` with `neighbors`-based adjacency — only the current room and its neighbors are clickable, unknown rooms show `?`. Boss alert uses `payload.activeBoss` (the current-run reply overrides the cached catalog value). An in-flight battle (`getDungeonBattle` 200) disables all actions and shows a "continue battle" button.

Actions: `dungeonNext` (linear only), `dungeonMove(roomIndex)` (mine cells), `dungeonRetreat` (mines, deeper than entrance), `dungeonExit` with confirm modal → result screen (`renderDungeonResult` or `onResult`).

Gotchas:
- A non-active run immediately hands off to the result screen — no "next room" there.
- `data.completed` after next is a race path only; normally the run completes during battle sync.
- Exits deep in a mine are blocked client-side (`not_at_entrance`) as well as server-side.
- Errors re-render nothing — only the message line and button states via `refreshButtons()`.
