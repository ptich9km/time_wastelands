# server/api/interludes.ts

## Purpose
Interlude REST surface (v0.61). Reads are lazy: `current` may materialize the
next offer — the same endpoint the player socket uses.

## Exports
- `interludeRoutes(app: FastifyInstance)` — registers:
  - `GET /api/interludes/current` — offer or null (`maybeOfferInterlude` +
    `serializeInterlude` on a fresh character read).
  - `POST /api/interludes/:id/choose { choiceId }` — applies the choice; when
    the resolution demands a fight, starts a battle (maxMobs 8,
    `skipLevelCheck`); a battle-start failure is reported as `battleError`,
    not a failed choice.
  - `POST /api/interludes/:id/decline` — only while `status === 'offered'`.
  - `GET /api/interludes/:id` — read-only; kept for the socket's reconnect flush.

## Gotchas
- Ownership is checked (`event.characterId`); battle-already-active maps to 409.
- Choices are final: the response replaces the offer with null.
