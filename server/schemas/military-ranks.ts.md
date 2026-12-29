# military-ranks.ts

Zod schemas for data/military-ranks.json (v0.6): the enlistment
office rank ladder. Rank perks are automatic rewards, not point
purchases; the data only names the ladder and each rank's perk.

Exports:
- `MilitaryRankSchema` — rank number, id, i18n name, required
  total mission completions (including repeats), and `perkId`
  (auto-granted perk from data/perks.json, branch "military").
- `MilitaryRanksFileSchema` — unique rank numbers and ids, at
  least one rank, rank 1 must exist, and `requiredMissions` must
  strictly grow with rank.
- Types `MilitaryRank`, `MilitaryRanksFile`.
