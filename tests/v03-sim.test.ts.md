Pins the balance simulation harness itself (used by `npm run sim`).

- Legal perk builds: every build fits its level's cumulative perk points and satisfies level/stat/previous-perk requirements; the legacy five-perk reference build is legal from level 6.
- makeFighter: level 6 uses the real stat budget and derived HP/AP; one full five-piece set equipped per level with set bonuses active; perks stack without double-counting HP; no fighter exceeds the real stat budget or STAT_MAX.
- simulateDungeon runs every room of a real dungeon and returns per-run counters.

Fixtures: :memory: DB + fs-loaded data via beforeAll; no HTTP server.
