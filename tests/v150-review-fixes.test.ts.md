Pins five review fixes.

- A branching recipe quest cannot be abandoned to farm both branches.
- Agent XP stays non-negative when a miner levels at the 250*level threshold.
- The v1.49 7-per-level stat grant rolls back once for existing saves; fresh saves get no top-up.
- Armor set display names stay unique in both languages.

Fixtures: :memory: DB, quest abandon + agent tick with fake timers, fs-loaded data/i18n; no HTTP server.
