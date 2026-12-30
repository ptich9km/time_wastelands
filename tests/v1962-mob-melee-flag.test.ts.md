# tests/v1962-mob-melee-flag.test.ts

Regression test for v1.96.2: `plague_hound` (`attack.range: 2`, `melee: true`)
must behave as a melee biter, not a ranged shooter.

- Adjacent player: `decideMobAction` returns `shoot` (bite in place) — the old
  ranged logic with reach 2 stepped away to keep distance.
- Out of reach: the hound moves toward the player until within reach 2.
- `runEnemyTurn` from adjacent: the hit log entry carries `meta.melee: true`
  and uses `battle.log.mob_melee_hit` («бьёт вас»), not the gun wording.

## Gotchas
- Mobs need `aware: true` in fixtures, or `runEnemyTurn` skips them silently.
- `runEnemyTurn` returns a cloned `newState` — log entries must be read from
  the result, not from the passed-in state.
