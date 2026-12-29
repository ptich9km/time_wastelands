Pins the battle WebSocket protocol and post-battle settlement (`syncAfterBattle`).

- WS: connect to active/finished/unknown battles (close codes 4000/4004), shoot with fixed RNG broadcasts HP updates, endTurn runs the mob turn and bumps the round, error replies instead of updates, ping/pong, updates fan out to all sockets of one battle.
- Sync: victory pays XP/levelup/loot exactly once, HP buffer clamps to persisted hp_max, defeat leaves 1 HP and 90% money at the start location, fled keeps battle HP without rewards, ammo is deducted for shots, REST abandon returns persisted rewards.

Fixtures: port-0 Fastify plus `battleWebsocketPlugin`, real `ws` clients, :memory: DB, fake RNG.
