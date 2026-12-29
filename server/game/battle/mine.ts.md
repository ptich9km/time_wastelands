# mine.ts

v0.6 mine-specific encounter helpers. Mine depth may outlevel the player, so
mob templates are scaled here in the battle layer instead of passing the travel
"too hard" gate.

- `scaleMobForMine(mob, depth, config)` — level bonus = floor(depth ×
  config.levelPerDepth); HP/damage multipliers, small raw-stat bonus (STAT_CAP
  50), pen +, END/HP re-derived via `npc-stats.ts`. Base mob level preserved.
- `MinePackScale { multiplier?, max? }` — from server config spawn settings.
- `minePack(room, scale?)` / `mineBossPack(boss, scale?)` — expand a room/boss
  mob pool to its pack size by cycling the pool (2 mobs × packSize 6 → 6
  participants), capped by `spawn.maxPackSize` (default 12).
- `gradeMineCrateItem(itemId, depth, rng)` — v1.49: crates follow the graded
  material ladder by depth (scrap→steel/heavy alloy, wood→resin/coal, leather
  upgrades).
- `rollMineCrate(config, rng, depth?)` — weighted roll against `crateChance`;
  null when the mine is quiet.
- `pickCrateHex(state, rng)` — random hex free of participants, obstacles and
  edge clutter; the caller stores it in `BattleState.crates`.

`service.ts` uses these at battle start; the engine grants crate loot through
the `crateLoot` side channel.
