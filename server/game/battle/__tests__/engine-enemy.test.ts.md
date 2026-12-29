# engine-enemy.test.ts

Vitest suite for the mob half of the engine: `runEnemyTurn` end to end (with
`decideMobAction` supplying decisions). Real `data/` game data + i18n, injected
RNG, participant fixtures; no DB.

Covers:
- aggressive mobs: approach, shots, melee;
- telegraphed abilities: ×2 telegraph damage and area telegraph behavior;
- player death handling inside the enemy turn;
- round and state transitions (phase, turn order, round advance);
- v0.52 mob rocket blast: radius damage with `MOB_EXPLOSIVE_DAMAGE_MULT`;
- v1.58 zero damage after armor: armor can fully absorb a hit (final damage 0,
  still logged) — pins the no-minimum-1 rule.
