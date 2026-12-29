# server/api/battle.ts

## Purpose
Battle REST API: start (Arena), read, join/leave, PvP timeout, skip, highlight, and the REST action path that shares the WS room broadcast.

## Exports
- `battleRoutes(app)` — `POST /api/battle/start`; `GET /api/battle/active`, `GET /api/battle/:id`; `POST /api/battle/:id/{abandon,join,leave,timeout,skip,actions,action}`; `GET /api/battle/:id/highlight`.

## Behavior
- start: in account mode only the Arena fight (`pipe_rat`, in a city, 30 s cooldown, weapon required); legacy zero-account mode keeps the permissive dev route.
- abandon: a host leaving co-op hands the host role to a living ally (v1.31); solo abandons close the session with no HP/loot settlement.
- join {side}: ally/enemy; a city siege (v1.72) is the exception allowing joins inside a safe zone; new participants start marked `disconnectedAt`. leave: non-host players only.
- skip: host ends a disconnected player's turn after `disconnectedSkipSeconds`.
- actions: a Zod `BattlePlanSchema` plan applied step by step; `endTurn` must be last; a failing step returns the partial state. Finished battles attach per-viewer rewards via `getBattleRewards`.

## Gotchas
- PvP deadlines are checked on every read/action (`expirePvpIfDue` / 409 `round_timeout`); any state change broadcasts the WS room and reschedules the PvP timer. All rules live in `processBattleAction` (service.ts).
