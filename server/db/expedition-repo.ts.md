# server/db/expedition-repo.ts

Purpose and role: v0.63 persisted expedition runs (`expedition_runs`), one
active run per character.

## Exports

- Types: `ExpeditionStatus = 'active' | 'completed' | 'failed'`,
  `ExpeditionRun` (modifierIds parsed from JSON, timestamps ISO).
- `createExpeditionRun(db, input): ExpeditionRun` — insert as active, trim
  the table (`id <= MAX(id) - 120`), throws if the re-read fails.
- `getExpeditionRun(db, id)`, `getActiveExpeditionRun(db, characterId)`.
- `advanceExpeditionRun(db, id, cleared, now?)` — updates `cleared`; when
  `cleared >= roomsTotal` the run flips to `completed` with `finished_at`.
  Returns the run; null-id/finished runs pass through unchanged.
- `failExpeditionRun(db, id, now?)` — only transitions an active run.

## Gotchas

- Explicit `characterId` argument (not the request context) — expeditions are
  driven by world code, not only by API handlers.
- Corrupt `modifier_ids_json` degrades to `[]`.
