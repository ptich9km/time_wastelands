# display.ts

One conversion from a stored item instance to the numbers the UI shows (v0.21). The raw definition is returned inside as `baseItem` so screens can mark upgraded/degraded values.

## Exports
- `effectiveItemForDisplay(item, condition, quality, config)` — weapons go through `effectiveWeapon`; armor gets per-zone `armorConditionValue` plus plate bonuses, energy armor and radiation protection (clamped 100) recomputed with the quality multiplier.

## Gotchas
- Never mutates the shared definition — every reader gets a fresh effective copy; the inventory row keeps its own condition/upgrades/quality.
