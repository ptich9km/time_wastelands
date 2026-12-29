# server/api/perks.ts

## Purpose
Perk tree state and taking a perk (v0.2-B1a). No UI here; the payload shape is
stable for the client.

## Exports
- `perkRoutes(app: FastifyInstance)` — registers:
  - `GET /api/perks` — available perks (with requirements, `isTaken`, `canTake`,
    lock `reason`), `takenIds`, `perkPoints`, synced military rank and psi info
    (unlock quest id / level, default 6).
  - `POST /api/perks/take { perkId }` — delegates to `takePerk`, then returns
    the refreshed character and perk list.

## Interactions
- The character passed to perk rules is augmented with `militaryRank`,
  `psiUnlocked` and `effectiveStats` (via `getCharacterStatsView`) because perk
  requirements check those.

## Gotchas
- Military ranks are synced (not just read) on every GET/take; `takePerk`
  receives profession bonuses as a plain argument.
