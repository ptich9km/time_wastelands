# engine.test.ts

Vitest suite for the player-side engine. Loads real `data/` (gameData,
battleConfig, items, mobs) and i18n; builds participant fixtures with
`initialZoneHp`; uses injected RNG, no DB — the engine stays pure.

Covers:
- ranged-retreat behavior surfaced through `decideMobAction`;
- `runEnemyTurn` NPC burst fire and movement trails (movePath records start hex
  and every step, `moveSeq` bumps once per moving turn);
- `applyAction` per action type: move (adjacency/occupancy/costs), shoot
  (hit chance, ammo/AP consumption, ground shots), aim (aim bonus via
  `aimBonusFor`), setStance, reload;
- `shootChance`, `battleHighlight`, `battleVictoryXp`, `xpToNextLevel` math.

Run as part of `npm test` (`vitest run`); use `--maxWorkers=2` on an 8-core box.
