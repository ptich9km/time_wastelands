Pins mission level scaling for overleveled characters.

- A rank-0 office task stays reachable at every level in every office.
- Overleveled mission mobs and every spawned wave scale by the band overshoot; in-band missions stay unchanged and scaling caps at level 22.

Fixtures: :memory: DB, real startBattle/processBattleAction + scaleMobForMission, fs-loaded data/i18n; no HTTP server.
