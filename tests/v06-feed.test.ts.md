Pins the world feed.

- The repo keeps newest entries first.
- GET /api/feed returns live world events, active mine bosses and the chronicle.

Fixtures: port-0 Fastify (feed routes), :memory: DB, addFeedEvent/listFeedEvents, a spawned mine boss and dungeon fixture, fs-loaded data/i18n.
