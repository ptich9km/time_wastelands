# contracts.ts

Zod schemas for data/contracts.json: contract-board jobs
(kill / deliver), including profession and repair variants.

Exports:
- `ContractSchema` — kind, board `locationId` (deliver adds
  `destinationId`), `targetId` (mob for kill, item for deliver),
  qty, gates (minLevel, faction rep, profession rank),
  `repairFactionId`/`repairTargetId` (restore job),
  `forcedEncounterFactionId` (assassin: forces the next road
  encounter), cooldown, optional `cargo` handed over on accept
  (player must physically carry it — a trade route).
- `ContractRewardSchema` — money/xp/items, `reputations` list plus
  the legacy singular `reputation` field kept for old saves.
- `ContractsFileSchema` — unique ids, min 1 contract.
- `contractReputations(contract)` — merges the legacy alias into
  the list (dedup by factionId); the canonical reader.
- Types `Contract`, `ContractsFile`, `ContractReputation`.

Cross-checks: deliver requires destinationId;
forcedEncounterFactionId only on kill; repair fields only on
deliver; repairTargetId requires repairFactionId.
