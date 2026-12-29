# capacity.ts

Inventory cells (v0.23). One unequipped row = one cell; stacks never take more than one. Without a backpack: 5 pockets accepting only `POCKET_TYPES` (gear, consumables, ammo, throwable, backpack). A backpack adds cells and allows materials, junk and scrolls.

## Exports
- `POCKET_CELLS = 5`, `POCKET_TYPES`, `BackpackBonus`, `CapacityState`, `FitEntry`, `FitResult` ('inventory_full' | 'needs_backpack').
- `getBackpackBonus(db, items)` — equipped backpack with quality-scaled `capacityKg`.
- `getCapacityState(db, items)` — used/max cells plus backpack info.
- `canFitEntries(db, entries, items)` — THE gate before any grant: shop buys, craft output, quest rewards, loot. Pure w.r.t. HTTP; callers decide whether failure is a 400 or a skipped loot entry.
- `filterEntriesWithReserved(...)` — fits entries while reserving space for already-planned grants.
- `canCarryWithoutBackpack(...)` — unequip check against pocket rules.
- `isLastBackpack(db, items, inventoryId)` — true when selling/dropping it would soft-lock the hide/thread/rope chain.

## Gotchas
- `isLastBackpack` guards both shop sale and dismantle; never remove that check.
