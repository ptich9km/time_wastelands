Pins dynamic mine boss persistence inside dungeon runs.

- One boss spawns into an eligible cell and stays until cleared; the GM event skips mines without a boss slot or with one already active.
- Inside a run, the boss is forced even in a cleared cell and its loot is paid exactly once.

Fixtures: port-0 Fastify (dungeon routes), :memory: DB, GM event picker, fs-loaded data/i18n.
