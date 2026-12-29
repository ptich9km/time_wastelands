Pins battlefield generation for field battles.

- startBattle uses the large field map unless the Arena explicitly passes the small one.
- Cover clusters are generated without ever fully blocking the path from the player to the mobs (reachability invariant).

Fixtures: :memory: DB, `buildBattleState`/`startBattle` service, hex neighbor math, fs-loaded data; no HTTP server.
