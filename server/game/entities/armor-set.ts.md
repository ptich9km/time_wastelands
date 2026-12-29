# armor-set.ts

Armor set bonuses (v0.6/v0.9): tiers unlock at 3/4/5 equipped pieces of the same set.

## Exports
- `ArmorWeightClass`, `ActiveArmorSetTier`, `ActiveArmorSet`, `ArmorSetBonuses` (flat stat/armor/hp/ap/dodge/poison + psi and discount multipliers), `emptyArmorSetBonuses()`.
- `getArmorSetBonuses(db, armorSets, equipped)` — reads equipped rows, groups by set; mixed-quality sets use the LOWEST quality for the tier bonus (per-piece armor still scales with its own quality via `qualityArmor`).
- `resolveArmorClass(...)` — resolves the effective armor-class of a piece for set matching.

## Gotchas
- Only AP and the five-piece stat tier scale with quality, capped at +2; HP/dodge/armor tiers are fixed because the pieces themselves already scale.
- Quality is an inventory-instance property (`inventory.quality`), never an item definition property.
