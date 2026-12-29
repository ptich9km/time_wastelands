# server/api/profession.ts

## Purpose
Profession catalog and the one-time choice (v0.2-B2a), plus paid respec change.

## Exports
- `professionRoutes(app: FastifyInstance)` — registers:
  - `GET /api/profession` — catalog with signature ability per profession
    (psionik has no dedicated ability; the first psi power stands in), current
    profession, rank view, respec cost and the blocking `changeError`.
  - `POST /api/profession/choose { professionId }` — first choice, free.
  - `POST /api/profession/change { professionId }` — paid, gated by
    `changeBlockReason`: not in a city, active battle, dungeon or mission run.

## Gotchas
- The change guards run both in the GET preview (`changeError`) and again on
  POST — the preview can go stale.
- Cost scales with level via `getProfessionChangeCost` and the data respec config.
