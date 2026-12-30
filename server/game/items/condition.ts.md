# condition.ts

Per-instance weapon/armor condition (v0.5). Repair restores current durability but PERMANENTLY lowers the instance maximum; after the configured number of repairs it sits at the floor (10% default) — still usable but jamming, with accuracy/damage/range penalties.

## Exports
- `ItemCondition { current, max, base, accuracy, magazine, range, damage }` — the upgrade levels double as condition fields.
- `conditionRatio`, `isCriticalCondition` (below `config.criticalRatio`).
- `effectiveWeapon(weapon, condition, config)` — copy of the definition with family-specific upgrades + critical penalties applied; never mutates `data/items.json`.
- `weaponAccuracyBonus`, `armorConditionValue(item, zone, condition, config, quality, type?)`.
- `repairCost`, `repairedMaxDurability`, `upgradeCost` — money math; `materialBand`, `repairResourceCost`, `upgradeResourceCost`, `plateResourceCost` — material costs by gate band.

## Gotchas
- Standing invariant: repair degradation is permanent — never soften it.
- Upgrade slot semantics per family come from `upgrades.ts` (melee/energy use `damage` differently than firearms).

v1.96.2: `armorConditionValue` uses three config bands instead of the single
critical cut: green (>= `armorWornRatio` 0.6) full strength, yellow
(`armorDamagedRatio` 0.3..0.6) ×`armorWornMult` 0.9, red (< 0.3)
×`armorDamagedMult` 0.5. Weapon jam/penalties stay on `criticalRatio`, now
0.3 to match the red band edge.
