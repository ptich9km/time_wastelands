Pins the PvP round timer and the leaderboard.

- Timer: PvP battles get a 60-second deadline per round; an overdue round expires through normal end-turn handling; solo battles are unaffected and the timeout API is served; a deadline sets on enemy join and late actions are rejected after expiry.
- Leaderboard art: 16 96x96 RGBA icons ship.
- Leaderboard: kills/deaths/PvP/battle results track from syncAfterBattle; entries sort by experience, kill rate and economy with ranks and viewer context; with no player characters, improved AI bots are shown.

Fixtures: port-0 Fastify (battle+leaderboard routes), :memory: DB, runWithCharacter + expirePvpRound, fs-loaded data/i18n.
