Pins crafting: recipe schema, canCraft rules, the craft transaction and REST API.

- data/recipes.json: dangling input/output/profession ids and duplicate recipe ids rejected; i18n parity.
- canCraft ordering: location is checked first (`not_in_city` everywhere in the wasteland), then level, ingredients, profession; caravan_stop counts as a workshop city.
- craft() swaps inputs for output transactionally - a failure granting the output rolls back the consumed ingredients.
- API: GET lists recipes with canCraft; POST crafts, and structured 400s for location/ingredients/unknown recipe.

Fixtures: port-0 Fastify (craft routes), :memory: DB, fs-loaded data.
