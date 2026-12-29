# profession-ranks.ts

Zod schemas for data/profession-ranks.json (v0.6 Spec-15): the
shared profession rank ladder used by contracts and progression.

Exports:
- `ProfessionRankSchema` — rank number, `points` threshold,
  i18n title, `contractMoneyMult` (contract payout multiplier).
- `ProfessionRanksFileSchema` — unique ranks, strictly increasing
  points, and rank 1 must start at 0 points.
- Types `ProfessionRank`, `ProfessionRanksFile`.
