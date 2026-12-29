# server/api/activities.ts

## Purpose
Scenario-master activities REST API (v0.6). Reads are lazy: the list endpoint
ensures a solo activity at the current location and one server-wide event.

## Exports
- `activityRoutes(app: FastifyInstance)` — registers:
  - `GET /api/activities` — visible solo + server activities (solo first, newest
    first) plus active mine bosses.
  - `POST /api/gm/activities` — external master / MCP hook; hidden (404) unless
    `GM_API_TOKEN` is set, auth via `x-gm-token`; picks a known template only.
  - `POST /api/activities/:id/join` — claims the activity atomically
    (`claimActivity`; losing the race is 409 `activity_claimed`) and starts the
    battle; a failed start releases the claim.

## Gotchas
- v1.93: a "rescue" may be a trap (`template.trapChance`) — no allies and extra
  enemies, announced by the `battle.log.activity_trap` opening log.
- Solo activities are location-bound and expire; safe zones refuse joining.
