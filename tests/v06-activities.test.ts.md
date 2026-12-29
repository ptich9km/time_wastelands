Pins the scenario-master activity generator and activities API.

- Generation: one solo activity at the current location plus one server event; old activities expire and the solo cooldown is respected.
- API: GET returns solo and server activities and a solo join starts a battle; an external GM/MCP token can materialize a template; joining a solo activity elsewhere is rejected.

Fixtures: port-0 Fastify (activity routes), :memory: DB, activity templates from data, fs-loaded data/i18n.
