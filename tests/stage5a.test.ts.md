Pins battle state persistence and the `/api/battle/start` API.

- battle-repo: create/get round-trips a full state (participants, obstacles, log) exactly, zone HP initialization, log append without duplicates, single-active-battle UNIQUE constraint.
- API: start validates mob ids/count/power (`too_hard`), 409 on an already active battle, GET `/active` not shadowed by `/:id`, lang query switches the log language, player carries equipped gear into the state.

Fixtures: port-0 Fastify (character+battle routes), :memory: DB, fs-loaded game data. Gotcha: battle states serialize to JSON in the DB, so deep-equality pins the exact schema.
