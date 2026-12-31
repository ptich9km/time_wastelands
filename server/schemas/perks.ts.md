# perks.ts

Zod schemas for data/perks.json (v0.2-B1a): perk tree with
branches, tiers, rank chains and prerequisite graph validation.

Exports:
- `PerkBranchSchema` — combat/survival/social/military/psi.
- `PerkEffectTypeSchema` — the full effect vocabulary (flat
  bonuses, multipliers, weapon-category effects, psi, resistances,
  regen, radiation...). `weapon_*` effects must carry `category`.
- `PerkEffectSchema` — type, `value` (min), optional `valueMax`.
- `PerkRequirementsSchema` — level/stat gates, optional military
  `rank` and `psi` flag, `previousPerks` list.
- `PerkSchema` — branch, tier (1-4), optional `chainId`/`rank`
  (D2-style rank chain; both set or both absent), `autoGranted`
  (military rank perks are never bought), effects.
- `PerksFileSchema` — validates: unique ids, previousPerks exist
  and sit on a strictly lower tier, chain ranks are 1..N without
  gaps, each rank requires the previous one, all chain members in
  one branch, and the prerequisite graph is acyclic (DFS
  `findCycle`, one report per cycle).
- Types `Perk`, `PerksFile`, `PerkEffect`, `PerkBranch`.

v1.98: new effect types carry_capacity_mult, medicine_heal_mult,
food_heal_mult, weapon_ap_discount; death_keep_ratio removed.
