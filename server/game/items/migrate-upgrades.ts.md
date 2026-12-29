# migrate-upgrades.ts

Boot-time migration (v0.78): old saves could upgrade melee weapons with the retired "accuracy" stat; melee now uses the dedicated damage upgrade.

## Exports
- `migrateLegacyMeleeUpgrades(db, items)` — for `inventory` and `bank_items`: rows of melee weapons with `upgrade_accuracy > 0` get `upgrade_damage = MAX(upgrade_damage, accuracy)` and `upgrade_accuracy = 0`. Returns changed count.

## Gotchas
- Transactional and idempotent; runs from `openDb()` alongside other explicit ALTER-style migrations (a `CREATE TABLE IF NOT EXISTS` change alone does not migrate old saves).
