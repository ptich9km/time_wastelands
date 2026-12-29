Pins dungeons: schema, entry rules, run lifecycle and REST API.

- data/dungeons.json: boss must be the last room, guaranteedLoot only on boss rooms, dangling location/mob ids rejected; i18n parity.
- canEnter checks level, location, no active run, no active battle.
- Runs: enter opens room 0, completion pays guaranteed loot once, exit fails the run without touching HP, victory advances the run, defeat fails it.
- API: /current, /next (blocked during an active battle), full walkthrough ends the run at the boss, location guard, 404 without a character.

Fixtures: port-0 Fastify (dungeon+battle routes), :memory: DB, fs-loaded data.
