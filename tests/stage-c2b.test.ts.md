Pins dungeon run locking, strict battle-to-run identification and auto-advance in sync.

- Run locks: travel/rest/heal return `active_dungeon_run`; medkit use inside the dungeon is allowed.
- isDungeonBattle matches by strict run id: a plain fight at a mine entrance is not a dungeon battle and respawns the location normally.
- syncAfterBattle auto-advances rooms on victory, completes the run at the boss, and a repeated sync does not double-advance.
- REST: /next serves the next room, /current reports completed status, /next after completion is 400, catalog hides mob ids; 404 without a character.

Fixtures: port-0 Fastify (dungeon+world+character routes), :memory: DB.
