# cooking.ts

Cooking skill progression and recipe learning (v0.70). Recipes with `requirements.cooking` are learned automatically when the skill reaches that rank.

## Exports
- `DEFAULT_COOKING_CONFIG` — neutral `SkillConfig` (cooking grants no combat bonus).
- `isCookingRecipe(recipe)` — has a cooking requirement.
- `ensureCookingRecipes(db, recipes)` — inserts every known-rank recipe into `known_recipes`; returns newly learned ids.
- `cookingSummary(db, characterLevel, recipes, config?)` — value/uses/cap/percent/level plus the first locked recipe (`nextRecipe`) and learned list; built on `skills.ts` helpers.

## Gotchas
- Learning is idempotent (`insertKnownRecipe` returns false when already known); call `ensureCookingRecipes` after any skill increment.
