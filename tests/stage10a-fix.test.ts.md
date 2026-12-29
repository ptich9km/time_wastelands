Pins the pipe_rat rebalance and spawn config schema of the 10a-fix pass.

- pipe_rat attack becomes 4-8 with pen 0 and range 1; all other mob fields stay unchanged.
- battle.json spawn.packSizeByLevel: the level ranges match the spec and the schema rejects an empty list, min > max and unordered maxLevel values.
- packSizeForLevel picks the right range per mob level; rollEncounter scales packs by level, with non-pack mobs still using soloMin/soloMax.
- buildBattleState places large packs (12 and 16 mobs) on unique hexes inside the map.

Fixtures: :memory: DB, deterministic RNG via `vi`, fs-loaded data/config and i18n; no HTTP server.
