# weight.ts

Inventory weight (v0.8): one shared formula for the API and the battle AP penalty (the old 1000*STR max made kg weights meaningless).

## Exports
- `carryCapacity(str, multiplier?, bonusKg?)` — `(20 + 4*STR) * mult + bonus`.
- `inventoryWeight(rows, itemsById)` — sums weights; partial ammo packs are charged proportionally via `ammoRoundCount`.
- `loadApPenalty(usedWeight, maxWeight, loadReduction?)` — TZ-style: above 50% effective load (after backpack reduction, capped 0.9) the character loses 1-10 battle AP, smooth via the reduction applied before the ratio.

## Gotchas
- Both the inventory screen (`load-status.ts`) and battle participants must use these — no local copies of the 50% rule.
