# server/api/teleports.ts

## Purpose
Paid teleport network (v0.38). A route is usable only from its `from` location;
the fee is charged in army tags and the loader keeps `to` 3-5 graph steps from
the faction base.

## Exports
- `teleportRoutes(app: FastifyInstance)` — registers:
  - `GET /api/teleports` — routes at the current location with fee, name key,
    `canAfford`, `isCurrent`.
  - `POST /api/teleport { routeId }` — charges the fee and moves the character
    inside one transaction: `updateCharacter`, `markVisited`,
    `recordCharacterVisit`, `openNeighbors`, `onExplore` (quest progress).

## Guards
- Active dungeon run / mission run → 400; active battle → 409; route not at
  current location → 400 `not_at_teleport`; insufficient money → 400.

## Gotchas
- Only routes whose `from` equals the character's location are offered and
  accepted; a routeId from another location silently fails as `not_at_teleport`.
