# server/db/character-repo.ts

Purpose and role: the `characters` table repository — row shape, listing,
creation, updates and the explicit full-cascade delete. Prepared statements;
the `end` stat column is always double-quoted (reserved word).

## Exports

- `interface CharacterRow` — full row including `has_custom_portrait`
  (computed EXISTS against `character_portraits`), points, psi, parental
  control and difficulty fields.
- `getCharacter(db, characterId?): CharacterRow | null` — explicit id or the
  request context (`activeCharacterId`).
- `listCharacters(db, accountId | null): CharacterSummary[]` — summary rows
  (incl. `has_custom_portrait`), ordered by id; null account = legacy
  orphan characters.
- `countCharacters(db, accountId | null): number` — max 6 per account is
  enforced by callers, not here.
- `insertCharacter(db, input, accountId): CharacterRow` — new characters
  inherit the account-wide `parental_control`/`difficulty_level` (v1.74).
- `updateCharacter(db, partial + id): CharacterRow` — builds the SET clause
  from a fixed field→column whitelist, always bumps `updated_at`.

## deleteCharacter and child tables

- `CHILD_TABLES` — every `character_id`-scoped table, deleted explicitly:
  foreign keys are off on existing databases (legacy schemas cannot enable
  them), so there is no cascade. `location_pois` has `character_id` but no
  FK and is the row where the manual list actually matters.
- `deleteCharacter(db, characterId): boolean` — one transaction: battle_log
  via battle_sessions subquery, battle_sessions, all CHILD_TABLES, then the
  character row.

## Gotchas

- `updateCharacter` cannot change `account_id`/`created_at` (omitted from the
  whitelist); no-op updates return the row without touching `updated_at`.
