# profession-rank.ts

Shared profession rank ladder (v0.6 Spec-15). Rank is derived from points, never stored as a column.

## Exports
- `ProfessionRankView { rank, points, nextRankPoints, titleKey, contractMoneyMult }`.
- `sortedRanks(ranks)`, `rankForPoints(points, ranks)` — highest rank whose threshold is met (defaults to rank 1 on empty data).
- `nextRankForPoints`, `maxProfessionPoints(ranks)` — top threshold.
- `getProfessionRankView(db, professionId, file)` — current/next view for the sheet.
- `grantProfessionPoints(db, professionId, delta, file)` — adds points via repo, returns `{ points, rank, rankUp }`; rankUp when the threshold crossing occurred.

## Gotchas
- Contract payouts use `contractMoneyMult` of this ladder; re-exported through `economy/contracts.ts`.
