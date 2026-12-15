// v0.78: old saves could upgrade melee weapons with the old "accuracy" stat.
// Melee now uses the dedicated damage upgrade; move those levels over on boot.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';

export function migrateLegacyMeleeUpgrades(
  db: Database.Database,
  items: Item[],
): number {
  const meleeIds = new Set(
    items
      .filter((item) => item.type === 'weapon' && item.weaponCategory === 'melee')
      .map((item) => item.id),
  );
  if (meleeIds.size === 0) return 0;
  let changed = 0;
  const apply = db.transaction(() => {
    for (const table of ['inventory', 'bank_items']) {
      const rows = db
        .prepare(
          `SELECT id, item_id, upgrade_accuracy FROM ${table} WHERE upgrade_accuracy > 0`,
        )
        .all() as Array<{ id: number; item_id: string; upgrade_accuracy: number }>;
      for (const row of rows) {
        if (!meleeIds.has(row.item_id)) continue;
        db.prepare(
          `UPDATE ${table}
           SET upgrade_damage = MAX(upgrade_damage, ?), upgrade_accuracy = 0
           WHERE id = ?`,
        ).run(row.upgrade_accuracy, row.id);
        changed += 1;
      }
    }
  });
  apply();
  return changed;
}
