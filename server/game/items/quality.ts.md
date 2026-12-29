# quality.ts

Instance quality (v0.6): the same definition exists as common/blue/yellow/purple instances. Crafted and shop gear stays common; boss/golden/military sources roll better tiers.

## Exports
- `ITEM_QUALITIES`, `ItemQuality`, `QUALITY_ARMOR_MULT` (1/1.15/1.3/1.5), `QUALITY_BONUS_ADD` (0..3 for set bonuses), `QUALITY_RANK`.
- `isItemQuality`, `normalizeQuality(value)` — unknown/null -> 'common'.
- `qualityArmor(armor, quality)` — per-zone armor scaled and rounded.
- `rollQuality(source, rng?)` — one roll per armor drop (boss/golden tables).
- `rollMilitaryQuality(rank, rng?)` — enlistment ranks; rank 4+ never below yellow.

## Gotchas
- Quality is an inventory-instance property (`inventory.quality`), preserved across bank/lots/trade — never a definition property.
