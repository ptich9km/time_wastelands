# server/api/expeditions.ts

## Purpose
Procedural expedition board (v0.63): offers are generated per location and
6-hour window; starting one persists a run and immediately opens the first
battle, later rooms start via `next` after each victory.

## Exports
- `expeditionRoutes(app: FastifyInstance)`.
- `EXPEDITION_COOLDOWN_MS = 30 * 60 * 1000` (v1.49: one expedition per 30
  minutes closes the infinite re-run farm; stored in `meta` per character).

## Routes
- `GET /api/expeditions` — offers only outside cities with
  `dangerLevel >= EXPEDITION_MIN_DANGER`, active run view and cooldown.
- `POST /api/expeditions/start { offerId }` — full guard chain (city, danger,
  run/battle/mission, cooldown), creates the run, starts battle with the
  expedition context; a failed start fails the run.
- `POST /api/expeditions/next` — room `run.cleared` battle.
- `POST /api/expeditions/exit` — fails the active run (kept rewards are lost).

## Gotchas
- Mob packs per room come from `pickExpeditionMobs` with modifiers; rewards
  settle in battle sync, not here.
