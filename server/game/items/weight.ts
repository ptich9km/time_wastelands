// v0.8: inventory weight. The old maxWeight was 1000 * STR, which made the
// kg-based item weights meaningless. Keep one shared formula for the API and
// for the battle AP penalty.

import type { Item } from '../../schemas/items';
import type { InventoryRow } from '../../db/inventory-repo';
import { ammoRoundCount } from './ammo';

export function carryCapacity(str: number, multiplier = 1): number {
  return Math.max(1, Math.round((20 + 4 * Math.max(0, str)) * Math.max(0.01, multiplier)));
}

export function inventoryWeight(
  rows: InventoryRow[],
  itemsById: Map<string, Item>,
): number {
  return rows.reduce((sum, row) => {
    const item = itemsById.get(row.itemId);
    if (!item) return sum;
    if (item.type === 'ammo' && item.charges) {
      return sum + (item.weight * ammoRoundCount(row, item.charges)) / item.charges;
    }
    return sum + item.weight * row.qty;
  }, 0);
}

/** TZ-style load penalty: above 50% load the character loses battle AP. */
export function loadApPenalty(usedWeight: number, maxWeight: number): number {
  if (maxWeight <= 0) return 0;
  const ratio = usedWeight / maxWeight;
  if (ratio <= 0.5) return 0;
  return Math.min(10, Math.max(1, Math.ceil((ratio - 0.5) * 10)));
}
