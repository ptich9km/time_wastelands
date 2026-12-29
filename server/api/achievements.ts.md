# server/api/achievements.ts

## Purpose
Single REST route exposing per-character achievements (v1.76). Thresholds are
evaluated lazily on the request, so unlocks and reward payouts happen here or on
the feed poll — there is no background job.

## Exports
- `achievementsRoutes(app: FastifyInstance)` — registers `GET /api/achievements`.

## Behavior
- `GET /api/achievements`: 400 `no_character` without an active character,
  otherwise returns `evaluateAchievements(db, gameData, character.id)` — the
  full catalog with progress, unlock flags and granted rewards.

## Interactions
- `getCharacter` reads the AsyncLocalStorage-bound character; `game/world/achievements`
  owns the rules and writes progress/rewards.

## Gotchas
- Evaluation has side effects (unlock + reward payout), so this GET is not
  read-only; the chronicle poll rides the same evaluation path.
