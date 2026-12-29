# server/api/city.ts

## Purpose
City prosperity endpoints (v0.89): settle a home city, patrol the streets, and
the mayor's daily report.

## Exports
- `cityRoutes(app: FastifyInstance)` — registers:
  - `POST /api/city/home { locationId }` — must be a city the character is in.
  - `POST /api/city/:id/patrol` — when crime > 0, builds a battle directly with
    `buildBattleState` + `createBattle` (not `startBattle`) against a crime pack
    picked by the location's upper level band; sets `context.crimeCityId` so a
    victory lowers crime.
  - `GET /api/city/report` — daily report, claimed once per day.
  - `GET /api/city/:id` — prosperity view without a full location fetch.

## Gotchas
- Crime mob ids are hard-banded by level (`crimeMobIds`): scouts → apex/overlord.
- Patrol skips `startBattle` intentionally — no level check, no mission context;
  the standard activity guards (dungeon/mission/battle) still apply.
