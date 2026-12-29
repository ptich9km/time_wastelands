# armor-sets.ts

Zod schemas for data/armor-sets.json (v0.9): sets are exactly five
armor pieces, one per paper-doll slot; bonuses unlock at 3/4/5
equipped pieces.

Exports:
- `ArmorSetTierSchema` — `pieces` (3|4|5), `type`
  (`ap/hp/dodge/armor/stat` plus profession-only effects:
  `psi_max_flat`, `psi_damage_mult`, `psi_heal_mult`,
  `repair_discount`, `upgrade_discount`), `value`.
- `ArmorSetTiersSchema` — the per-class table
  (light: ap/dodge/stat, medium: hp/dodge/stat, heavy:
  hp/armor/stat); each entry's piece count and type are pinned.
- `ArmorSetSchema` — id, level, weightClass, thematic `stat`,
  exactly 5 item ids, optional `profession` and `faction` locks.
  Profession sets must carry their own 3-tier `tiers` list;
  non-profession sets must not.
- `ArmorSetsFileSchema` — unique set ids, no item may belong to
  two sets.

Types: `ArmorSet`, `ArmorSetsFile`, `ArmorSetTier`, etc.
