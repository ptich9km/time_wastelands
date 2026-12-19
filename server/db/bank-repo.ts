// v0.6-LAN3: city bank storage. Item instances move between `inventory` and
// `bank_items` as whole rows so condition, upgrades and loose rounds survive.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';
import { normalizeQuality, type ItemQuality } from '../game/items/quality';
import { ammoRoundCount, splitAmmoRounds } from '../game/items/ammo';

export interface BankRow {
  id: number;
  itemId: string;
  qty: number;
  durability: number | null;
  durabilityMax: number | null;
  upgradeAccuracy: number;
  upgradeMagazine: number;
  upgradeRange: number;
  upgradeDamage: number;
  rounds: number;
  quality: ItemQuality;
  boundTo: string | null;
}

interface DbRow {
  id: number;
  item_id: string;
  qty: number;
  durability: number | null;
  durability_max: number | null;
  upgrade_accuracy: number;
  upgrade_magazine: number;
  upgrade_range: number;
  upgrade_damage: number;
  rounds: number;
  quality?: string | null;
  bound_to?: string | null;
}

function toRow(row: DbRow): BankRow {
  return {
    id: row.id,
    itemId: row.item_id,
    qty: row.qty,
    durability: row.durability,
    durabilityMax: row.durability_max,
    upgradeAccuracy: row.upgrade_accuracy,
    upgradeMagazine: row.upgrade_magazine,
    upgradeRange: row.upgrade_range,
    upgradeDamage: row.upgrade_damage,
    rounds: row.rounds ?? 0,
    quality: normalizeQuality(row.quality),
    boundTo: row.bound_to ?? null,
  };
}

const SELECT_BANK =
  `SELECT id, item_id, qty, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to
   FROM bank_items WHERE character_id = ? ORDER BY id`;

const SELECT_INVENTORY =
  `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to
   FROM inventory WHERE id = ? AND character_id = ?`;

export function getBank(db: Database.Database): BankRow[] {
  return (db.prepare(SELECT_BANK).all(activeCharacterId(db)) as DbRow[]).map(toRow);
}

export type DepositResult =
  | { ok: true; bankId: number }
  | { ok: false; error: 'not_found' | 'equipped' | 'invalid_qty' };
export type WithdrawResult =
  | { ok: true; inventoryId: number }
  | { ok: false; error: 'not_found' | 'invalid_qty' };

function insertBankRow(
  db: Database.Database,
  characterId: number,
  row: DbRow,
  qty: number,
  rounds: number,
): number {
  const res = db
    .prepare(
      `INSERT INTO bank_items
       (character_id, item_id, qty, durability, durability_max,
        upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      characterId,
      row.item_id,
      qty,
      row.durability,
      row.durability_max,
      row.upgrade_accuracy,
      row.upgrade_magazine,
      row.upgrade_range,
      row.upgrade_damage,
      rounds,
      normalizeQuality(row.quality),
      row.bound_to ?? null,
    );
  return Number(res.lastInsertRowid);
}

function insertInventoryRow(
  db: Database.Database,
  characterId: number,
  row: DbRow,
  qty: number,
  rounds: number,
): number {
  const res = db
    .prepare(
      `INSERT INTO inventory
       (character_id, item_id, qty, equipped_slot, durability, durability_max,
        upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      characterId,
      row.item_id,
      qty,
      row.durability,
      row.durability_max,
      row.upgrade_accuracy,
      row.upgrade_magazine,
      row.upgrade_range,
      row.upgrade_damage,
      rounds,
      normalizeQuality(row.quality),
      row.bound_to ?? null,
    );
  return Number(res.lastInsertRowid);
}

// v0.21: withdrawing a stackable item must grow an existing inventory stack
// instead of creating a second row. Ammo needs its loose rounds combined, not
// just the pack count.
function mergeInventoryStack(
  db: Database.Database,
  characterId: number,
  row: DbRow,
  qty: number,
  rounds: number,
  roundsPerPack: number,
): number {
  const existing = db
    .prepare(
      `SELECT id, qty, rounds FROM inventory
       WHERE character_id = ? AND item_id = ? AND equipped_slot IS NULL AND quality = ?
       ORDER BY id LIMIT 1`,
    )
    .get(characterId, row.item_id, normalizeQuality(row.quality)) as
    | { id: number; qty: number; rounds: number }
    | undefined;
  if (!existing) {
    return insertInventoryRow(db, characterId, row, qty, rounds);
  }
  if (roundsPerPack > 0) {
    const total =
      ammoRoundCount(existing, roundsPerPack) +
      ammoRoundCount({ qty, rounds }, roundsPerPack);
    const split = splitAmmoRounds(total, roundsPerPack);
    db.prepare('UPDATE inventory SET qty = ?, rounds = ? WHERE id = ?').run(
      split.qty,
      split.rounds,
      existing.id,
    );
  } else {
    db.prepare('UPDATE inventory SET qty = qty + ? WHERE id = ?').run(qty, existing.id);
  }
  return existing.id;
}

function mergeBankStack(
  db: Database.Database,
  characterId: number,
  row: DbRow,
  qty: number,
  rounds: number,
  roundsPerPack: number,
): number {
  const existing = db
    .prepare(
      `SELECT id, qty, rounds FROM bank_items
       WHERE character_id = ? AND item_id = ? AND quality = ?
       ORDER BY id LIMIT 1`,
    )
    .get(characterId, row.item_id, normalizeQuality(row.quality)) as
    | { id: number; qty: number; rounds: number }
    | undefined;
  if (!existing) {
    return insertBankRow(db, characterId, row, qty, rounds);
  }
  if (roundsPerPack > 0) {
    const total =
      ammoRoundCount(existing, roundsPerPack) +
      ammoRoundCount({ qty, rounds }, roundsPerPack);
    const split = splitAmmoRounds(total, roundsPerPack);
    db.prepare('UPDATE bank_items SET qty = ?, rounds = ? WHERE id = ?').run(
      split.qty,
      split.rounds,
      existing.id,
    );
  } else {
    db.prepare('UPDATE bank_items SET qty = qty + ? WHERE id = ?').run(qty, existing.id);
  }
  return existing.id;
}

function requestedQty(value: number | undefined, max: number): number | null {
  if (value === undefined) return max;
  if (!Number.isInteger(value) || value < 1 || value > max) return null;
  return value;
}

export function depositInventoryItem(
  db: Database.Database,
  inventoryId: number,
  qty?: number,
  roundsPerPack = 0,
  stackable = false,
): DepositResult {
  const characterId = activeCharacterId(db);
  const row = db.prepare(SELECT_INVENTORY).get(inventoryId, characterId) as
    | (DbRow & { equipped_slot: string | null })
    | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  if (row.equipped_slot !== null) return { ok: false, error: 'equipped' };
  const moveQty = requestedQty(qty, row.qty);
  if (moveQty === null) return { ok: false, error: 'invalid_qty' };
  let bankId = 0;
  db.transaction(() => {
    if (moveQty === row.qty) {
      bankId = stackable
        ? mergeBankStack(db, characterId, row, row.qty, row.rounds, roundsPerPack)
        : insertBankRow(db, characterId, row, row.qty, row.rounds);
      db.prepare('DELETE FROM inventory WHERE id = ? AND character_id = ?').run(
        inventoryId,
        characterId,
      );
      return;
    }
    let bankQty = moveQty;
    let bankRounds = row.rounds;
    let sourceQty = row.qty - moveQty;
    let sourceRounds = row.rounds;
    if (roundsPerPack > 0) {
      const total = ammoRoundCount(row, roundsPerPack);
      const moved = Math.min(total, moveQty * roundsPerPack);
      const bank = splitAmmoRounds(moved, roundsPerPack);
      const source = splitAmmoRounds(total - moved, roundsPerPack);
      bankQty = bank.qty;
      bankRounds = bank.rounds;
      sourceQty = source.qty;
      sourceRounds = source.rounds;
    }
    if (bankQty < 1) return;
    bankId = stackable
      ? mergeBankStack(db, characterId, row, bankQty, bankRounds, roundsPerPack)
      : insertBankRow(db, characterId, row, bankQty, bankRounds);
    if (sourceQty < 1) {
      db.prepare('DELETE FROM inventory WHERE id = ? AND character_id = ?').run(
        inventoryId,
        characterId,
      );
    } else {
      db.prepare(
        'UPDATE inventory SET qty = ?, rounds = ? WHERE id = ? AND character_id = ?',
      ).run(sourceQty, sourceRounds, inventoryId, characterId);
    }
  })();
  return { ok: true, bankId };
}

export function withdrawBankItem(
  db: Database.Database,
  bankId: number,
  qty?: number,
  roundsPerPack = 0,
  stackable = false,
): WithdrawResult {
  const characterId = activeCharacterId(db);
  const row = db
    .prepare(
      `SELECT id, item_id, qty, durability, durability_max,
              upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality, bound_to
       FROM bank_items WHERE id = ? AND character_id = ?`,
    )
    .get(bankId, characterId) as DbRow | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  const moveQty = requestedQty(qty, row.qty);
  if (moveQty === null) return { ok: false, error: 'invalid_qty' };
  let inventoryId = 0;
  db.transaction(() => {
    if (moveQty === row.qty) {
      inventoryId = stackable
        ? mergeInventoryStack(db, characterId, row, row.qty, row.rounds, roundsPerPack)
        : insertInventoryRow(db, characterId, row, row.qty, row.rounds);
      db.prepare('DELETE FROM bank_items WHERE id = ? AND character_id = ?').run(
        bankId,
        characterId,
      );
      return;
    }
    let invQty = moveQty;
    let invRounds = row.rounds;
    let sourceQty = row.qty - moveQty;
    let sourceRounds = row.rounds;
    if (roundsPerPack > 0) {
      const total = ammoRoundCount(row, roundsPerPack);
      const moved = Math.min(total, moveQty * roundsPerPack);
      const inv = splitAmmoRounds(moved, roundsPerPack);
      const source = splitAmmoRounds(total - moved, roundsPerPack);
      invQty = inv.qty;
      invRounds = inv.rounds;
      sourceQty = source.qty;
      sourceRounds = source.rounds;
    }
    if (invQty < 1) return;
    inventoryId = stackable
      ? mergeInventoryStack(db, characterId, row, invQty, invRounds, roundsPerPack)
      : insertInventoryRow(db, characterId, row, invQty, invRounds);
    if (sourceQty < 1) {
      db.prepare('DELETE FROM bank_items WHERE id = ? AND character_id = ?').run(
        bankId,
        characterId,
      );
    } else {
      db.prepare(
        'UPDATE bank_items SET qty = ?, rounds = ? WHERE id = ? AND character_id = ?',
      ).run(sourceQty, sourceRounds, bankId, characterId);
    }
  })();
  return { ok: true, inventoryId };
}
