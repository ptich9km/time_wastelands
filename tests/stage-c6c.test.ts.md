Pins recipe content: coverage, acyclicity and sources.

- C6c recipes load alongside the four originals; unique ids; every input/output item exists; a recipe exists for every ammo type; level ranges stay playable.
- Every level-1 recipe is obtainable (workshop training or a quest); no item-level recipe cycles.
- Directionality: craft_electronics is one-way, titan armor consumes a hitech_vest (upgrade, not a cycle), AP ammo upgrades medium without a reverse recipe.
- ru/en name/description keys for every recipe.

Fixtures: pure data/fs suite via loader; no DB. Anti-arbitrage topology contract for the recipe graph.
