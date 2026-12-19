// v1.27: older trade transfers inserted a fresh row for stackable goods,
// leaving duplicate stacks in existing saves. Fold such rows back together
// on boot: non-unique items of the same quality merge, ammo combines rounds.
// Unique gear and rows with custom durability/upgrades stay separate.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';
import { ammoRoundCount, splitAmmoRounds } from './ammo';
import { normalizeQuality } from './quality';
import { isUniqueItem } from './unique';

interface StackRow {
  id: number;
  character_id: number;
  item_id: string;
  qty: number;
  durability: number | null;
  durability_max: number | null;
  upgrade_accuracy: number;
  upgrade_magazine: number;
  upgrade_range: number;
  upgrade_damage: number;
  rounds: number;
  quality: string | null;
}

function hasCustomFields(row: StackRow): boolean {
  return (
    row.durability !== null ||
    row.durability_max !== null ||
    row.upgrade_accuracy > 0 ||
    row.upgrade_magazine > 0 ||
    row.upgrade_range > 0 ||
    row.upgrade_damage > 0
  );
}

export function migrateDuplicateStacks(
  db: Database.Database,
  items: Item[],
): number {
  const defs = new Map(items.map((item) => [item.id, item]));
  let merged = 0;
  const apply = db.transaction(() => {
    for (const table of ['inventory', 'bank_items']) {
      const rows = db
        .prepare(
          `SELECT id, character_id, item_id, qty, durability, durability_max,
                  upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage,
                  rounds, quality
           FROM ${table} ORDER BY id`,
        )
        .all() as StackRow[];
      const groups = new Map<string, StackRow[]>();
      for (const row of rows) {
        const def = defs.get(row.item_id);
        if (!def || isUniqueItem(def) || hasCustomFields(row)) continue;
        const key = `${row.character_id}|${row.item_id}|${normalizeQuality(row.quality)}`;
        const group = groups.get(key);
        if (group) group.push(row);
        else groups.set(key, [row]);
      }
      for (const group of groups.values()) {
        if (group.length <= 1) continue;
        const [keep, ...rest] = group;
        const def = defs.get(keep.item_id)!;
        if (def.type === 'ammo') {
          const total = group.reduce(
            (sum, row) => sum + ammoRoundCount(row, def.charges),
            0,
          );
          const split = splitAmmoRounds(total, def.charges);
          db.prepare(`UPDATE ${table} SET qty = ?, rounds = ? WHERE id = ?`).run(
            split.qty,
            split.rounds,
            keep.id,
          );
        } else {
          const totalQty = group.reduce((sum, row) => sum + row.qty, 0);
          db.prepare(`UPDATE ${table} SET qty = ? WHERE id = ?`).run(totalQty, keep.id);
        }
        const remove = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
        for (const row of rest) {
          remove.run(row.id);
          merged += 1;
        }
      }
    }
  });
  apply();
  return merged;
}

interface UniqueStackRow extends StackRow {
  equipped_slot: string | null;
  bound_to: string | null;
}

// Old loot aggregation could create a unique armor/weapon/backpack row with
// qty > 1 (for example two bandits both dropping worn_boots). Split every such
// row into separate single-unit rows; an equipped slot stays on the first one.
export function splitUniqueStacks(
  db: Database.Database,
  items: Item[],
): number {
  const defs = new Map(items.map((item) => [item.id, item]));
  let split = 0;
  const apply = db.transaction(() => {
    for (const table of ['inventory', 'bank_items'] as const) {
      const equippedColumn =
        table === 'inventory' ? 'equipped_slot' : 'NULL AS equipped_slot';
      const rows = db
        .prepare(
          `SELECT id, character_id, item_id, qty, ${equippedColumn},
                  durability, durability_max, upgrade_accuracy, upgrade_magazine,
                  upgrade_range, upgrade_damage, rounds, quality, bound_to
           FROM ${table} WHERE qty > 1 ORDER BY id`,
        )
        .all() as UniqueStackRow[];
      for (const row of rows) {
        const def = defs.get(row.item_id);
        if (!def || !isUniqueItem(def)) continue;
        const extra = row.qty - 1;
        db.prepare(`UPDATE ${table} SET qty = 1 WHERE id = ?`).run(row.id);
        for (let i = 0; i < extra; i += 1) {
          if (table === 'inventory') {
            db.prepare(
              `INSERT INTO inventory
                 (character_id, item_id, qty, equipped_slot, durability, durability_max,
                  upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to)
               VALUES (?, ?, 1, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ).run(
              row.character_id,
              row.item_id,
              row.durability,
              row.durability_max,
              row.upgrade_accuracy,
              row.upgrade_magazine,
              row.upgrade_range,
              row.upgrade_damage,
              row.rounds,
              normalizeQuality(row.quality),
              row.bound_to,
            );
          } else {
            db.prepare(
              `INSERT INTO bank_items
                 (character_id, item_id, qty, durability, durability_max,
                  upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to)
               VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ).run(
              row.character_id,
              row.item_id,
              row.durability,
              row.durability_max,
              row.upgrade_accuracy,
              row.upgrade_magazine,
              row.upgrade_range,
              row.upgrade_damage,
              row.rounds,
              normalizeQuality(row.quality),
              row.bound_to,
            );
          }
          split += 1;
        }
      }
    }
  });
  apply();
  return split;
}
