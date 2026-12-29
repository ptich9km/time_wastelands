# food-loot.ts

v0.70 ingredient drops from defeated NPCs; called by the loot pipeline in
`sync.ts` (only place that writes loot to the DB).

- `FoodLootDrop { itemId, qty }`.
- `rollFoodDrops(mob, rng, { isGolden? })` — mob tags pick the pool:
  - humans/humanoids: clean_water, wild_herbs, edible_roots, berries, mutant_egg,
    wild_mushroom; robots-only drop nothing.
  - animals (animal/insect/rodent/bear/dog): raw_meat, fat_grubs, ...
  - spore: mushroom/herb pool.
  - 75% chance of one ingredient stack (25% qty 2) — at most one stack per mob so
    a fight cannot flood the backpack with eight food items.
  - humans: rare cooked dish (4%; golden 16%) from a fixed four-dish list.
  - `boss_candidate` or golden variants add wild_mushroom ×2.

Pure RNG-injected roll; no DB access.
