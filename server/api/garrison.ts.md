# server/api/garrison.ts

## Purpose
Local garrison assault (v0.48) and city sieges (v1.72). The strategic layer
owns the aggregate garrison; this route materializes it into a real squad and
writes the capture back on victory (context handled by battle sync).

## Exports
- `garrisonRoutes(app: FastifyInstance)` — registers:
  - `POST /api/location/:id/garrison/attack` — non-city: one battle against
    `buildGarrisonMobs`. City: a siege run (`insertSiegeRun`) with
    `siegeRoomCount` rooms built by `buildSiegeRoomMobs`, room 0 first.
  - `POST /api/location/:id/garrison/next` — starts the next siege room from
    the active siege run.

## Guards and faction rules
- The location must be the character's; standard run/battle guards apply, but
  the safe-zone rejection is intentionally absent here — the siege is the one
  sanctioned fight inside a city.
- Neutral characters may liberate a controlled place but cannot claim neutral
  ground; own or allied faction control is refused.

## Context keys
- `garrisonLocationId`, `garrisonControllerId`, `garrisonStrength`,
  `factionVictimId` (only when a controller exists), `siegeRunId/Room/Rooms`.
