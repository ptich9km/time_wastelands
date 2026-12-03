// v0.6-LAN3: city bank storage. Item instances move between `inventory` and
// `bank_items` as whole rows so condition, upgrades and loose rounds survive.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';
import { normalizeQuality, type ItemQuality } from '../game/items/quality';

export interface BankRow {
  id: number;
  itemId: string;
  qty: number;
  durability: number | null;
  durabilityMax: number | null;
  upgradeAccuracy: number;
  upgradeMagazine: number;
  upgradeRange: number;
  rounds: number;
  quality: ItemQuality;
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
  rounds: number;
  quality?: string | null;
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
    rounds: row.rounds ?? 0,
    quality: normalizeQuality(row.quality),
  };
}

const SELECT_BANK =
  `SELECT id, item_id, qty, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, rounds, quality
   FROM bank_items WHERE character_id = ? ORDER BY id`;

const SELECT_INVENTORY =
  `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, rounds, quality
   FROM inventory WHERE id = ? AND character_id = ?`;

export function getBank(db: Database.Database): BankRow[] {
  return (db.prepare(SELECT_BANK).all(activeCharacterId(db)) as DbRow[]).map(toRow);
}

export type DepositResult = { ok: true; bankId: number } | { ok: false; error: 'not_found' | 'equipped' };
export type WithdrawResult = { ok: true; inventoryId: number } | { ok: false; error: 'not_found' };

export function depositInventoryItem(
  db: Database.Database,
  inventoryId: number,
): DepositResult {
  const characterId = activeCharacterId(db);
  const row = db.prepare(SELECT_INVENTORY).get(inventoryId, characterId) as
    | (DbRow & { equipped_slot: string | null })
    | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  if (row.equipped_slot !== null) return { ok: false, error: 'equipped' };
  let bankId = 0;
  db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO bank_items
         (character_id, item_id, qty, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, rounds, quality)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        characterId,
        row.item_id,
        row.qty,
        row.durability,
        row.durability_max,
        row.upgrade_accuracy,
        row.upgrade_magazine,
        row.upgrade_range,
        row.rounds,
        normalizeQuality(row.quality),
      );
    bankId = Number(res.lastInsertRowid);
    db.prepare('DELETE FROM inventory WHERE id = ? AND character_id = ?').run(
      inventoryId,
      characterId,
    );
  })();
  return { ok: true, bankId };
}

export function withdrawBankItem(
  db: Database.Database,
  bankId: number,
): WithdrawResult {
  const characterId = activeCharacterId(db);
  const row = db
    .prepare(
      `SELECT id, item_id, qty, durability, durability_max,
              upgrade_accuracy, upgrade_magazine, upgrade_range, rounds, quality
       FROM bank_items WHERE id = ? AND character_id = ?`,
    )
    .get(bankId, characterId) as DbRow | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  let inventoryId = 0;
  db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO inventory
         (character_id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, rounds, quality)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        characterId,
        row.item_id,
        row.qty,
        row.durability,
        row.durability_max,
        row.upgrade_accuracy,
        row.upgrade_magazine,
        row.upgrade_range,
        row.rounds,
        normalizeQuality(row.quality),
      );
    inventoryId = Number(res.lastInsertRowid);
    db.prepare('DELETE FROM bank_items WHERE id = ? AND character_id = ?').run(
      bankId,
      characterId,
    );
  })();
  return { ok: true, inventoryId };
}
