# server/api/leaderboard.ts

## Purpose
Server-wide player leaderboard endpoint (v0.96).

## Exports
- `leaderboardRoutes(app: FastifyInstance)` — registers `GET /api/leaderboard`.

## Behavior
- `GET /api/leaderboard?sort=...`: delegates to
  `getLeaderboard(db, gameData, sort, viewerId)`. The viewer character id (or
  null) is only used to mark the viewer's row; a viewer is not required.

## Gotchas
- On a server with no player characters the board falls back to the persistent
  AI world agents — the route intentionally does not 404 without a character.
