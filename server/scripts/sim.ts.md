# sim.ts

Balance simulation built on the REAL battle engine: every fight
runs full turn cycles (applyAction / runEnemyTurn) on the 16x8
map with the live battleConfig. `npm run sim`; warnings are
informational, the script never fails. Also a library: other sim
scripts import its fighter builders.

Exports:
- `PERK_BUILD`, `LEGAL_PERK_BUILDS` — the reference perk build and
  legal per-level prefixes (the full build is legal from level 6).
- `simStatBudget(level)`, `simStatBuild(level)` — deterministic
  legal stat allocations: creation points + STAT_POINTS_PER_LEVEL
  per level, capped at STAT_MAX; leftovers go to STR/END.
  Level-table rows are only reference builds, not legal builds.
- `makeFighter(db, level)` / `applyPerkBuild(...)` / `resetFighter`
  — build a real Character row with level-appropriate gear
  (armor set per band, weapon per band).
- `runBattle`, `simulate(fighter, mobIds, battles)` — full fights
  with a greedy AI (`chooseAction`: reload, shoot when in
  range/LOS, `stepTowardRange` movement otherwise); returns
  winrate/rounds/damage stats.
- `simulateDungeon(...)` — dungeon-run simulation.
- `report(...)` / `main()` — CLI: prints per-level and per-dungeon
  balance tables.

Gotcha: it opens its own DB and loads data/ at import time.
