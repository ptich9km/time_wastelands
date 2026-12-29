# craft.ts

Crafting core (v0.2-C6a/v0.3): recipe lookup, possibility check, instant craft, real-time craft jobs and recipe learning.

## Exports
- `getRecipe`, `getAllRecipes`, `getHeldRecipeIds(inventory, items)` — known = learned rows + recipe scrolls in inventory (one-use scrolls are consumed by `craft()`).
- `ensureStarterRecipes(db, recipes)` — grants initial recipes.
- `isWorkshopLocation(...)` — workshop teaches only non-gear recipes.
- `canCraft(db, recipe, character, ...)` — gate: city-only, level, profession, cooking rank, known, no active job, ingredients present (with `MissingIngredient[]`).
- `craftableTimes(...)` / `MAX_CRAFT_BATCH = 500` — batch size math.
- `craft(...)` — instant mode or timed job mode; capacity failures are `inventory_full` / `needs_backpack`.
- `describeActiveJob`, `claimCraft(db, ...)` — collect a finished job; cooking skill increments on craft and re-runs `ensureCookingRecipes`.

## Gotchas
- Character id from `activeCharacterId()`; output goes through `canFitEntries` before any item is consumed.
- Craft output may never exceed input vendor value — pinned by `tests/v06-craft-arbitrage.test.ts` using `vendor.ts`.
