// v0.23: inventory cells. One unequipped row is one cell; a stack never takes
// more than one. Without a backpack the character has five pockets that only
// accept carried gear and consumables. A backpack adds cells and can carry
// crafting materials, junk and recipe scrolls.
//
// This module is deliberately pure with respect to HTTP: callers decide whether
// a failed check becomes a 400 (shop/craft/quests) or a skipped loot entry.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';
import { getEquipped, getInventory } from '../../db/inventory-repo';
import { normalizeQuality, QUALITY_ARMOR_MULT, type ItemQuality } from './quality';
import { isUniqueItem } from './unique';

export const POCKET_CELLS = 5;

/** Types a character can carry without a backpack. */
export const POCKET_TYPES: ReadonlySet<string> = new Set([
  'weapon',
  'throwable',
  'ammo',
  'armor',
  'consumable',
  // A found backpack must be carryable, otherwise it can never be equipped.
  'backpack',
]);

export interface BackpackBonus {
  itemId: string;
  cells: number;
  capacityKg: number;
  loadReduction: number;
  quality: ItemQuality;
}

export interface CapacityState {
  usedCells: number;
  pocketCells: number;
  backpackCells: number;
  maxCells: number;
  backpack: BackpackBonus | null;
}

export interface FitEntry {
  itemId: string;
  qty: number;
  quality?: ItemQuality;
}

export type FitResult =
  | { ok: true }
  | { ok: false; error: 'inventory_full' | 'needs_backpack' };

function itemMap(items: Item[]): Map<string, Item> {
  return new Map(items.map((item) => [item.id, item]));
}

/** Equipped backpack with quality applied to its carry capacity. */
export function getBackpackBonus(
  db: Database.Database,
  items: Item[],
): BackpackBonus | null {
  const equipped = getEquipped(db).find((entry) => entry.slot === 'backpack');
  if (!equipped) return null;
  const item = itemMap(items).get(equipped.itemId);
  if (!item || item.type !== 'backpack') return null;
  const quality = normalizeQuality(equipped.quality);
  const mult = QUALITY_ARMOR_MULT[quality] ?? 1;
  return {
    itemId: item.id,
    cells: item.backpack.cells,
    capacityKg: Math.round(item.backpack.capacityKg * mult * 10) / 10,
    loadReduction: item.backpack.loadReduction,
    quality,
  };
}

export function getCapacityState(
  db: Database.Database,
  items: Item[],
): CapacityState {
  const rows = getInventory(db);
  const backpack = getBackpackBonus(db, items);
  const usedCells = rows.filter((row) => row.equippedSlot === null).length;
  const backpackCells = backpack?.cells ?? 0;
  return {
    usedCells,
    pocketCells: POCKET_CELLS,
    backpackCells,
    maxCells: POCKET_CELLS + backpackCells,
    backpack,
  };
}

function stackKey(itemId: string, quality: ItemQuality): string {
  return `${itemId}|${quality}`;
}

function isUnique(item: Item): boolean {
  return isUniqueItem(item);
}

/**
 * Checks whether a batch of additions fits. The simulation mirrors `addItem`:
 * non-unique rows merge by item id and quality, unique gear always takes a new
 * cell. `qty` is validated by the caller; this function only counts rows.
 */
export function canFitEntries(
  db: Database.Database,
  entries: FitEntry[],
  items: Item[],
): FitResult {
  const byId = itemMap(items);
  const rows = getInventory(db);
  const backpack = getBackpackBonus(db, items);
  const allowed = backpack !== null;
  let usedCells = rows.filter((row) => row.equippedSlot === null).length;
  const maxCells = POCKET_CELLS + (backpack?.cells ?? 0);
  const stacks = new Set(
    rows
      .filter((row) => row.equippedSlot === null)
      .map((row) => stackKey(row.itemId, normalizeQuality(row.quality))),
  );

  for (const entry of entries) {
    if (entry.qty <= 0) continue;
    const item = byId.get(entry.itemId);
    // Unknown ids are left to the data validator; never block a migration or a
    // removed item row here.
    if (!item) continue;
    const quality = normalizeQuality(entry.quality);
    const unique = isUniqueItem(item);
    const key = stackKey(entry.itemId, quality);
    if (!unique && stacks.has(key)) continue;
    if (!allowed && !POCKET_TYPES.has(item.type)) {
      return { ok: false, error: 'needs_backpack' };
    }
    // Unique gear takes one cell per physical unit; a qty > 1 entry is several
    // items even if a caller aggregated them.
    const cellsNeeded = unique ? Math.max(1, entry.qty) : 1;
    if (usedCells + cellsNeeded > maxCells) {
      return { ok: false, error: 'inventory_full' };
    }
    usedCells += cellsNeeded;
    if (!unique) stacks.add(key);
  }
  return { ok: true };
}

/**
 * v1.42: keep only battle-loot entries that still fit after reserving room
 * for higher-priority rewards (mission completion). Reserved entries are
 * simulated first with the exact same stack/unique rules as `canFitEntries`.
 */
export function filterEntriesWithReserved<T extends FitEntry>(
  db: Database.Database,
  entries: T[],
  reserved: FitEntry[],
  items: Item[],
): T[] {
  const byId = itemMap(items);
  const rows = getInventory(db);
  const backpack = getBackpackBonus(db, items);
  const allowed = backpack !== null;
  let usedCells = rows.filter((row) => row.equippedSlot === null).length;
  const maxCells = POCKET_CELLS + (backpack?.cells ?? 0);
  const stacks = new Set(
    rows
      .filter((row) => row.equippedSlot === null)
      .map((row) => stackKey(row.itemId, normalizeQuality(row.quality))),
  );
  const tryAdd = (entry: FitEntry): FitResult => {
    if (entry.qty <= 0) return { ok: true };
    const item = byId.get(entry.itemId);
    if (!item) return { ok: true };
    const quality = normalizeQuality(entry.quality);
    const unique = isUniqueItem(item);
    const key = stackKey(entry.itemId, quality);
    if (!unique && stacks.has(key)) return { ok: true };
    if (!allowed && !POCKET_TYPES.has(item.type)) {
      return { ok: false, error: 'needs_backpack' };
    }
    const cellsNeeded = unique ? Math.max(1, entry.qty) : 1;
    if (usedCells + cellsNeeded > maxCells) {
      return { ok: false, error: 'inventory_full' };
    }
    usedCells += cellsNeeded;
    if (!unique) stacks.add(key);
    return { ok: true };
  };
  for (const entry of reserved) tryAdd(entry);
  const kept: T[] = [];
  for (const entry of entries) {
    if (tryAdd(entry).ok) kept.push(entry);
  }
  return kept;
}
export interface UnequipCheck {
  ok: boolean;
  error?: 'backpack_in_use';
  usedCells?: number;
  maxCells?: number;
}

/**
 * Removing the equipped backpack must not strand crafting materials outside
 * the five pockets. The removed backpack itself becomes a carried row, so it
 * occupies one of the five pockets and only four carried rows may remain.
 * Equipping a smaller backpack is checked separately by the API.
 */
export function canCarryWithoutBackpack(
  db: Database.Database,
  items: Item[],
  ignoredInventoryId: number | null = null,
): UnequipCheck {
  const byId = itemMap(items);
  const rows = getInventory(db).filter(
    (row) => row.equippedSlot === null && row.id !== ignoredInventoryId,
  );
  const totalRows = rows.length + 1;
  for (const row of rows) {
    const item = byId.get(row.itemId);
    if (item && !POCKET_TYPES.has(item.type)) {
      return {
        ok: false,
        error: 'backpack_in_use',
        usedCells: totalRows,
        maxCells: POCKET_CELLS,
      };
    }
  }
  if (totalRows > POCKET_CELLS) {
    return {
      ok: false,
      error: 'backpack_in_use',
      usedCells: totalRows,
      maxCells: POCKET_CELLS,
    };
  }
  return { ok: true, usedCells: totalRows, maxCells: POCKET_CELLS };
}

/**
 * True when the given row is the only backpack the character owns. The
 * starter pack is no longer item-bound, so this guard replaces the old
 * permanent `bound` tag: a spare pack can be sold or dropped, the last one
 * cannot.
 */
export function isLastBackpack(
  db: Database.Database,
  items: Item[],
  inventoryId: number,
): boolean {
  const byId = itemMap(items);
  const rows = getInventory(db);
  const target = rows.find((row) => row.id === inventoryId);
  if (!target || byId.get(target.itemId)?.type !== 'backpack') return false;
  return rows.filter((row) => byId.get(row.itemId)?.type === 'backpack').length <= 1;
}

