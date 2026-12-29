Pins world travel: the travel rules layer, world-repo helpers and `/api/travel` + `/api/world` endpoints.

- `canTravel` adjacency/connection checks (unknown id, asymmetric links rejected).
- `getTravelOptions` per-terrain timings and `canQuick` only for visited locations.
- World-repo: neighbor visibility, visited-always-visible, cleanup of stale location rows.
- API: travel blocked during an active battle, encounter may roll on a mid-path auto-step, world payload hides server-only fields (description/art/spawnTable), location detail 403 when invisible.

Fixtures: port-0 Fastify (character+world routes), :memory: DB, fake RNG via `vi` for encounter rolls.
