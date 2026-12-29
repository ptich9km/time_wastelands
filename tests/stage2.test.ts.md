Pins character creation basics: the character entity against :memory: SQLite and the `/api/character` REST routes.

- `createCharacter` defaults (hp_max 65, ap_max 21, zero PER/INT, start location); duplicate creation raises `character_exists`.
- Name validation and null before creation.
- API: GET without a character is 404 `no_character`; POST then GET round-trip; second POST is 409; client-supplied extra stats are ignored; bad name is 400.

Fixtures: Fastify on port 0 with only `characterRoutes` registered, fresh :memory: DB per test.
