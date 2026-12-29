# military.ts

Enlistment-office rank ladder (v0.6): ranks derive from total mission completions; no rank-points column exists.

## Exports
- `MilitaryState { totalMissions, rank, next, ranks }`.
- `getMilitaryState(db, ranks)` — sums `getMissionCompletions`, sorts ranks, picks earned/next.
- `syncMilitaryRanks(db, ranks)` — idempotently grants each earned rank's perk via `INSERT OR IGNORE` into `character_perks` (composite PK prevents duplicates).

## Gotchas
- Rank perks are auto-granted; respec must not refund them (see `respec.ts` `autoGranted`).
- Rank also feeds the shop buy discount (2%/rank, cap 10%) in `shop.ts`.
