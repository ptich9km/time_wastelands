# server/api/characters.ts

## Purpose
Character list for accounts (v0.4): up to six characters per account, creation,
selection, portrait fetch and deletion. Legacy single-character routes stay in
character.ts.

## Exports
- `charactersRoutes(app: FastifyInstance)` — registers:
  - `GET /api/characters` — list + active id + `MAX_CHARACTERS_PER_ACCOUNT`.
  - `GET /api/characters/:id/portrait` — PNG, `private, no-store`.
  - `POST /api/characters` — create (limit 409, unique name case-insensitive);
    auto-selects the new character in the session.
  - `POST /api/characters/:id/select` — sets `sessions.character_id`.
  - `DELETE /api/characters/:id` — clears session selection if needed, deletes
    with explicit child-table cleanup (foreign keys are off).

## Gotchas
- Ownership is always re-checked via `listCharacters(db, accountId)` before any
  per-id action. `createCharacter` errors are mapped by message string.
- Creating records the start location as a visit (player stats).
