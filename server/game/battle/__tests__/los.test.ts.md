# los.test.ts

Vitest suite for `los.ts` geometry. Pure fixtures: 5×5 test maps (empty, center
wall, corner wall) with `wall`/`crate` obstacle builders; no game data, no RNG.

Covers:
- `hasLineOfSight` — walls on the path block; shooter/target hexes never block;
- `hasMeleePath` — endpoints included, melee-blocking obstacles;
- `inBounds`;
- `canMoveTo` — out_of_bounds / blocked / occupied / not_adjacent reasons;
- `reachableHexes` — BFS respects obstacles and maxSteps;
- `lineHexes` intermediate-hex selection.

Guards the geometry the engine, AI and `laser.ts` all depend on.
