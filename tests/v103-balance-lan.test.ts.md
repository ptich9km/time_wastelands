Pins v1.03 balance, new mobs, rate limits and LAN lobby battles.

- Trade perk stack caps at -50% buy / +50% sell; weapon_damage_bonus aggregates value..valueMax ranges per category.
- New mobs fill the empty high levels (11/13/17/21/24) with sprites; every location spawn stays inside its levelRange.
- Action rate limits: only economy/battle POST routes are mapped; up to the limit per identity then 429; a full bucket is refused.
- LAN lobby battles: co-op starts with both players on the player side, PvP puts them on opposing sides; only the host can start and PvP needs two players.

Fixtures: port-0 Fastify (lobby REST+WS with rate-limit plugin), :memory: DB, fake timers for buckets, fs-loaded data/i18n.
