Pins the shop import world event.

- The event adds a one-time stock bonus and a price discount; the bonus applies once per restock window and again after the next restock.
- GET /api/shop/:id exposes importEvent plus the restocked catalog.

Fixtures: port-0 Fastify (shop routes), :memory: DB, activity template to trigger the event, fake timers around RESTOCK_MS, fs-loaded data/i18n.
