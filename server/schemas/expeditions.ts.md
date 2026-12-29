# expeditions.ts

Zod schemas for data/expeditions.json (v0.63): procedural
expedition runs. Offers are generated from a seed plus the
modifier pool; only accepted runs are stored, so refreshing the
offer list stays stable without extra DB rows.

Exports:
- `ExpeditionEffectSchema` — extraMobs, levelBonus (raises the
  picker's mob level band), eliteFirst/goldenFirst, moneyMult
  (final payout only); defaults via `prefault({})`.
- `ExpeditionModifierSchema` — id, i18n keys, effects.
- `ExpeditionRewardsSchema` — baseMoney, moneyPerLevel,
  moneyPerDanger.
- `ExpeditionsFileSchema` — rooms (battles per run, default 3),
  offerCount (default 3), rewards, at least 3 modifiers with
  unique ids.

Types: `ExpeditionsFile`, `ExpeditionModifier`, `ExpeditionEffect`,
`ExpeditionRewards`.
