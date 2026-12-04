// v0.8: flat stat bonuses from equipped gear. Kept separate from armor-set
// bonuses because set pieces and ordinary items can both contribute.

import type { Item, StatBonusKey } from '../../schemas/items';

export const STAT_BONUS_KEYS: StatBonusKey[] = ['str', 'agi', 'int', 'end', 'per', 'intel'];

export type StatBonusTotals = Record<StatBonusKey, number>;

export function emptyStatBonuses(): StatBonusTotals {
  return { str: 0, agi: 0, int: 0, end: 0, per: 0, intel: 0 };
}

export function addStatBonuses(
  totals: StatBonusTotals,
  bonuses: Partial<StatBonusTotals> | undefined,
): StatBonusTotals {
  if (!bonuses) return totals;
  for (const key of STAT_BONUS_KEYS) totals[key] += bonuses[key] ?? 0;
  return totals;
}

export function statBonusesOf(item: Item | undefined): StatBonusTotals {
  return addStatBonuses(emptyStatBonuses(), item?.statBonuses);
}

/** Sums `statBonuses` from every equipped row. */
export function equippedStatBonuses(
  rows: Array<{ itemId: string; equippedSlot?: string | null }>,
  items: Item[],
): StatBonusTotals {
  const byId = new Map(items.map((item) => [item.id, item]));
  const totals = emptyStatBonuses();
  for (const row of rows) {
    addStatBonuses(totals, byId.get(row.itemId)?.statBonuses);
  }
  return totals;
}
