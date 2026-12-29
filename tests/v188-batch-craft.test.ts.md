Pins batch crafting.

- One call crafts a whole pile (140 fiber to 280 thread); the request clamps to the materials that exist.
- A timed recipe stays at one job and refuses a second batch; the batch rolls back when the backpack cannot hold the output.
- Batch size derives from inputs, scrolls and the single job slot; a single request caps at MAX_CRAFT_BATCH.
- API: the reply reports the batch size the materials allow; the old single-craft reply shape holds when no qty is sent; a recipe with no materials never reports a batch.

Fixtures: port-0 Fastify (craft routes), :memory: DB, known-recipe insertion, fs-loaded data/i18n.
