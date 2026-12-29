# migrate-stacks.ts

Boot-time migration (v1.27): older trade transfers inserted fresh rows for stackables, leaving duplicate stacks. Folds them back together.

## Exports
- `migrateDuplicateStacks(db, items)` — over `inventory` and `bank_items`: merges non-unique rows with identical `character|item|quality` and no custom fields (durability/upgrades); ammo merges rounds via `ammoRoundCount`/`splitAmmoRounds`. Returns merged count.
- `splitUniqueStacks(db, items)` — inverse safety: splits rows whose qty > 1 but which are unique-item types (one instance per row invariant).

## Gotchas
- Gear instances are one inventory row each with preserved condition/upgrades/quality — these migrations enforce that; run once from `openDb()`, idempotent.
