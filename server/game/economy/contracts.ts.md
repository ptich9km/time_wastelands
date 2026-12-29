# contracts.ts

Repeatable contract board: delivery, kill and generated repair-job contracts,
including profession/guild contracts and rank rewards. HTTP-free; API maps
`ContractResult` errors to statuses.

## Exports
- `ContractStatus` ('available'|'active'|'cooldown'), `ContractReason` (rejection cause union), `ContractView`, `ContractRewards`.
- `GUILD_REPUTATION_SOFT_CAP = 25`, `GUILD_REPUTATION_SLOW_GAIN = 1` — circle rep climbs like early levels: full reward to the soft cap, then +1 per contract.
- `buildRepairContracts()` — per-territorial-faction deliver job (faction-specific repair item, e.g. soviet -> `repair_robot`).
- `getAllContracts`, `findContractIn`, `getContractBoard` — board assembly with per-contract status/progress/reason.
- `sameOrAlliedFaction(a, b)`, `contractFactionBlocked(...)` — own-faction/foreign-faction gating.
- `acceptContract(deps)`, `abandonContract`, `claimContract(deps)` — lifecycle; claim pays money/xp/items, reputations, guild tokens, profession points (rank-up detection), optional repair reputation.
- `onContractKill`, `getForcedEncounterFactionId` — kill-contract progress hook; contract forces encounter faction.
- `contractProfessionRank`; re-exports `maxProfessionPoints`, `repairAmount`.

## Interactions / gotchas
- Character id comes from `activeCharacterId()` (AsyncLocalStorage).
- Claims route through `canFitEntries` capacity check; level-up uses `applyLevelUp` from battle formulas.
- Contract definitions live in `data/contracts.json` (Zod schema `contracts`).
