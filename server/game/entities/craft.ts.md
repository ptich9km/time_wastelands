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

v1.99.1: crafting grants character XP. `CRAFT_XP_PER_LEVEL = 60` per recipe
`requirements.level` per made item; `grantCraftXp` mirrors the quest/mission
level-up loop (applyLevelUp + xpToNextLevel) and writes the row directly.
Instant recipes pay in `craft()`; timed jobs pay in `claimCraft()` (an abandoned
job never pays). Both results optionally carry `xpGained`/`levelUp`/`newLevel`;
callers without `progression` deps (CraftProgressionDeps) keep the old shape —
XP is skipped. The API route builds deps from gameData (levelTable, xpConfig,
perk + profession bonuses) via `progressionDeps()`.
