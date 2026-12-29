Pins the battle abandon endpoint (`/api/battle` abandon).

- Abandoning an active battle succeeds and finalizes status/result.
- Abandoning an already finished battle is 400 `battle_finished`; unknown id is 404.
- After abandon, `/api/battle/active` is empty and a new battle can start.

Fixtures: port-0 Fastify (character+battle routes), :memory: DB, fs-loaded data. Small regression suite around the active-battle lifecycle.
