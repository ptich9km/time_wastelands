# tests/v1961-mob-pathing.test.ts

Regression test for v1.96.1 mob pathing: enemy AI approach movement must route
around obstacles instead of idling or oscillating.

- Builds a wall+spur obstacle layout (map 14×10, fixed coordinates) where the
  old greedy one-step approach walked into a dead-end pocket and revisited the
  hex (5,6) forever; the BFS-based step uses the passable lane.
- Simulates `decideMobAction` moves for a melee `spore_youth` (aggressive,
  moveAp 4, apMax 17 → 4 reachable steps) for up to 6 rounds, resetting AP per
  round, until it reaches melee distance of the player.
- Asserts: (1) the mob reaches melee range, (2) no hex is ever visited twice —
  any revisit is the oscillation the fix removes.

## Gotchas
- The scenario is sensitive to `mobNpcApMax / mobMoveAp` (reachable depth 4);
  with 3 steps the old greedy algorithm happens to succeed, so do not swap the
  mob for a different one casually.
- vitest swallows `console.log` unless `--disableConsoleIntercept` is passed;
  debug the move sequence that way.
