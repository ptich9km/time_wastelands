# recipes.ts

Zod schemas for data/recipes.json (v0.2-C6a): crafting recipes.
Item/profession references are checked by
`createRecipesFileSchema`, not here.

Exports:
- `RecipeRequirementsSchema` — level gate, optional profession,
  optional cooking skill rank (v0.70; such recipes are learned
  automatically when cooking reaches the rank).
- `RecipeInputSchema` / `RecipeOutputSchema` — itemId + qty.
- `RecipeSchema` — 1..6 inputs, one output, `craftTime` seconds
  (0 = instant), `starter` flag (starter recipes are known from
  the first workbench visit; everything else is bought as a
  blueprint or taught by training).
- `RecipesFileSchema` — unique recipe ids.
- `createRecipesFileSchema(refs)` — loader variant: every input,
  the output and the profession requirement must exist.
- Types `Recipe`, `RecipesFile`, `RecipeRefs`.

Content-source invariant (enforced in loader.crossValidate):
gear recipes ship only as one-use scrolls; craft() consumes the
scroll item.

v1.99.6: recipe inputs limit raised 6 -> 7 (the two tier-8 lab recipes
carried radium to seven ingredients).
