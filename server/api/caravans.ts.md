# server/api/caravans.ts

## Purpose
Interception of expired high-tier shop offers being carried away (v0.6). The
fight is a normal battle; battle sync grants the item on victory.

## Exports
- `caravanRoutes(app: FastifyInstance)` — registers:
  - `GET /api/caravans?locationId=` — list at a location (defaults to the
    character's location), id / item / guards count / expiry.
  - `POST /api/caravans/:id/attack` — starts the guard battle via `startBattle`
    with `maxMobs: 5`, `requireWeapon`, `skipLevelCheck` and the caravan
    context (`{ id, locationId, itemId }`).

## Guards
- 404 for bad id/caravan, 400 when not standing at the caravan's location, an
  active dungeon run or mission run exists; 409 on an existing battle.

## Interactions
- `game/economy/caravans` (lifecycle), `battle/service.startBattle` — sync
  settles the caravan item, not this route.

## Gotchas
- The attack requires being in the caravan's location but the GET accepts an
  explicit `locationId` query, so you can list caravans elsewhere.
