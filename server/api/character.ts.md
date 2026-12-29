# server/api/character.ts

## Purpose
Legacy single-character REST API (Stage 2): the full character payload,
creation, stat points, respec, rest and paid heal.

## Exports
- `characterRoutes(app: FastifyInstance)` — registers:
  - `GET /api/character` — the richest payload in the game: one-minute online
    regen tick (server-gated, applies location radiation), lazy territory
    income accrual into an unclaimed bucket, resolved stats view with
    HP/AP/base/equipment/perk/profession/set/food breakdowns, armor class,
    skills, military rank, respec cost, parental flags and active food buffs.
  - `POST /api/character/territory/collect` — claims accrued income.
  - `POST /api/character` — create (legacy single-slot rule in zero-account
    mode; validation errors mapped by message).
  - `POST /api/character/stats` — spend stat points (city, out of battle).
  - `POST /api/character/respec { mode }` — stats or perks, paid.
  - `POST /api/character/rest` — city-only, 5 min cooldown, 30% * medic
    `healMult`, capped at the persisted `hp_max` (set/gear HP is battle-only).
  - `POST /api/character/heal` — paid full heal, cost `max(5, missing HP)`.

## Gotchas
- Only `name` was client-authored historically; stats/gender/portrait are
  validated server-side. Both recovery routes refuse dungeon/mission runs.
