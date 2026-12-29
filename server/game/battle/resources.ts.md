# resources.ts

v0.5 common wasteland resource drops. Every defeated mob rolls each resource
independently; quantity grows with mob level and danger tags (boss/elite/ranged/
human/spore), not a fixed loot table. Called from the loot pipeline in `sync.ts`.

- `RESOURCE_IDS` — scrap_metal, polymer, wood, sulfur, plant_fiber.
  `GRADED_METAL_IDS` / `GRADED_LEATHER_IDS` / `CRAFT_MATERIAL_IDS` /
  `ALL_RESOURCE_ITEM_IDS` — v0.88 graded spreads on top of the base five.
- `ResourceStreaks` — per-resource dry-streak counters (persisted by the caller).
- `RESOURCE_DRY_LIMIT = 3` — after three wins without a resource, the next
  victory forces one unit (anti-dry-streak pity, keeps individual fights random).
- `mobDanger(mob, options)` — rough danger rating from tags + elite/golden
  variants; drives chance/quantity only.
- `metalGradeFor(level, danger, rng)` / `leatherGradeFor(...)` — quality spread
  by level band (0: 1–6, 1: 7–14, 2: 15+), danger shifts mass upward; danger ≥ 5
  can bump leather one band.
- `rollResourceDrops(mob, rng, options)` — per-resource chance (base + tag bias,
  × `dropMultiplier` for the Skillfull digger perk in mines), qty range from
  level+danger; scrap rolls resolve through the metal grade spread; animals
  additionally roll hides of their band; a guaranteed pity roll prevents
  "only a rat pelt" dead ends.
- `applyResourcePity(loot, streaks)` — updates streaks from one victory's loot
  and returns forced drops (exactly one unit per streaked-out resource); the
  caller persists the mutated streak map.

Pure, RNG-injected; no DB.
