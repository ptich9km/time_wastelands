# server/db/contract-repo.ts

Purpose and role: v0.6-LAN3 persistence for the repeatable contract board
(`character_contracts`) — one row per character+contract, reused across
acceptances.

## Exports

- `interface CharacterContractRow` — contractId, status
  (`active | completed`), progress, acceptedAt, cooldownUntil, completedAt.
- `getContractRows(db)` — all rows of the active character.
- `getContractRow(db, contractId)`, `getActiveContract(db)` (newest active).
- `startContract(db, contractId, acceptedAt)` — upsert that RESETS the row
  to active/progress 0/clears cooldown; acceptance is legal only while the
  cooldown has passed (checked by the API layer).
- `setContractProgress(db, contractId, progress)` — guarded by
  `status = 'active'`.
- `completeContract(db, contractId, cooldownUntil, completedAt)`.

## Gotchas

- All queries go through `activeCharacterId(db)`.
- The "one active contract per character" invariant is a partial unique index
  created by the `openDb()` migration — this repo relies on it implicitly.
