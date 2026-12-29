# server/db/interlude-repo.ts

Purpose and role: v0.61 persisted interlude offers (`player_events`). One row
is one card handed to the player; the row keeps the choice and resolution so
the server never trusts the client and a reconnect can restore the offer.

## Exports

- Types: `InterludeStatus = 'offered' | 'accepted' | 'declined' | 'expired'`,
  `PlayerEvent` (payload parsed from JSON, ISO timestamps).
- `createInterlude(db, input): PlayerEvent` — insert as `offered`, trim the
  table (`id <= MAX(id) - 400`).
- `getInterlude(db, id)`, `getOpenInterlude(db, characterId, now)` — the
  single unexpired offered card (newest wins).
- `expireInterludes(db, characterId, now): number` — bulk-expire overdue
  offers for one character.
- `resolveInterlude(db, id, status, choiceId, now)` — guarded by
  `status = 'offered'`: a card resolves exactly once, the first answer wins.
- `countOffersSince(db, characterId, since)` — rate gate for handing out
  cards.
- `lastOfferedAt(db, characterId): Map<templateId, timestamp>` — newest offer
  per template, used for per-card cooldowns.

## Gotchas

- Expiry is lazy (called from ticks/reads), never a background job.
- Corrupt payloads degrade to `{}`.
