Pins mission wave semantics inside battle runs.

- An assassinate mission cannot finish while other enemies are alive; survive missions cannot be won by passing turns - every wave must die.
- Rat-clearing missions require kills, not turn-passing.
- Killing a wave extends the map and spawns the next room.

Fixtures: :memory: DB, real `startBattle`/`processBattleAction`, MISSION_WAVE_WIDTH from config, fs-loaded data/i18n; no HTTP server.
