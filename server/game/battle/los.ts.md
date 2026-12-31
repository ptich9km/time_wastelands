# los.ts

Pure geometry checks for battle: line of sight, projectile paths, melee paths,
movement legality and BFS reachability. No state mutation, no RNG.

- `inBounds(hex, w, h)` — map bounds test (axial rectangle).
- `lineHexes(from, to)` — intermediate hexes of the center-to-center line,
  endpoints excluded; a tiny epsilon nudge makes corner-grazing lines round
  deterministically.
- `hasLineOfSight({from, to, obstacles, ...})` — only `blocksLos` obstacles on
  intermediate hexes block; shooter and target hexes never obstruct themselves.
- `obstacleBlocksProjectile(o)` / `hasProjectilePath(...)` — v1.70: low obstacles
  (rocks, crates, trees) can be flown over; only wall/small_building/barricade/
  holo_barrier (or explicit `blocksProjectile`) stop rockets and thrown items.
- `hasMeleePath(...)` — unlike LOS it includes both endpoints; uses `blocksMelee`.
  Accepts object or `(from, to, obstacles)` call forms; bounds inferred when omitted.
- `canMoveTo(...)` → `MoveCheckResult` — bounds, `blocksMove`, occupancy and
  strict adjacency (exactly distance 1; movement is single-step).
- `reachableHexes({from, maxSteps, ...})` — BFS over passable hexes within
  maxSteps; start hex excluded, result is a set of `hexKey` strings.

Consumed by the engine (`applyAction`, `runEnemyTurn`), the AI, and `laser.ts`.

v1.99.4: `hasThrowPath` — thrown explosives arc over ANY cover (walls,
barricades, sandbags included); only bounds are checked. Rockets keep
`hasProjectilePath` (low obstacles cleared, walls/buildings/barriers block).
