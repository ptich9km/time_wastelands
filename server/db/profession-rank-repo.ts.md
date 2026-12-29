# server/db/profession-rank-repo.ts

Purpose and role: v0.6 Spec-15 per-character profession progression
(`character_profession_rank`, profession points).

## Exports

- `interface ProfessionRankRow { professionId, points, updatedAt }`.
- `getProfessionPoints(db, professionId): number` — 0 when absent.
- `listProfessionPoints(db): ProfessionRankRow[]` — all professions of the
  active character, ordered by id.
- `setProfessionPoints(db, professionId, points)` — upsert; negative values
  truncated to 0, timestamp refreshed.
- `addProfessionPoints(db, professionId, delta, cap): number` — clamps to
  `[current, cap]`, negative deltas ignored; returns the new value.

## Gotchas

- The cap is passed by the caller (rank ladder lives in the profession
  definitions), not stored here.
- All queries scoped by `activeCharacterId(db)`.
