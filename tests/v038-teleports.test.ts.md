Pins teleport pads: data placement and the jump API.

- Data: each pad sits 3-5 steps from its neutral city; landings are outside cities.
- API: routes list at the pad, the fee is charged on arrival, a route that does not start here is rejected, and an uncovered fee blocks the jump.

Fixtures: port-0 Fastify (teleport routes), :memory: DB, fs-loaded world data/i18n.
