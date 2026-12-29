Pins recipe learning and real-time craft jobs.

- Starter flags grant nothing to a new character and stay idempotent; a recipe learned before the flags were removed is preserved; canCraft rejects an unknown recipe before checking ingredients.
- learnRecipe deducts the trainer price and marks known; refuses already-known, too-expensive and level-locked recipes.
- Craft jobs: inputs are consumed at start, one job is created, the output is granted only on claim; a second job is blocked until the first is claimed.
- API: GET lists only learned recipes plus the active job; claim rejects early and succeeds once finished; training catalog via GET, purchase via POST; training refused outside a workshop or for unknown recipes.

Fixtures: port-0 Fastify (craft+npc routes), :memory: DB, fs-loaded data/i18n.
