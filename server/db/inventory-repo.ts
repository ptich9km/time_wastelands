// Stage 4b: inventory repository — items, equipment, requirements checks.

import type Database from 'better-sqlite3';
import type { Item } from '../schemas/items';
import type { Character } from '../game/entities/character';
import type { Quest } from '../schemas/quests';
import { onItemAdded } from '../game/entities/quest';
import { activeCharacterId } from './context';
import { normalizeQuality, type ItemQuality } from '../game/items/quality';

export const EQUIP_SLOTS = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots', 'backpack'] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];

export interface InventoryRow {
  id: number;
  itemId: string;
  qty: number;
  equippedSlot: EquipSlot | null;
  durability: number | null;
  durabilityMax: number | null;
  upgradeAccuracy: number;
  upgradeMagazine: number;
  upgradeRange: number;
  upgradeDamage: number;
  // v0.5-fix: rounds left in the last ammo pack; 0 means a full pack.
  rounds: number;
  // v0.6: common | blue | yellow | purple, instance-only.
  quality: ItemQuality;
}

export interface InventoryInstanceMeta {
  durability?: number | null;
  durabilityMax?: number | null;
  upgradeAccuracy?: number;
  upgradeMagazine?: number;
  upgradeRange?: number;
  upgradeDamage?: number;
  rounds?: number;
  quality?: ItemQuality;
}

export interface EquippedEntry {
  slot: EquipSlot;
  inventoryId: number;
  itemId: string;
  durability: number | null;
  durabilityMax: number | null;
  upgradeAccuracy: number;
  upgradeMagazine: number;
  upgradeRange: number;
  upgradeDamage: number;
  quality: ItemQuality;
}

export type EquipCheck =
  | { ok: true }
  | { ok: false; missing: Record<string, { need: number; have: number } | true> };

interface Row {
  id: number;
  item_id: string;
  qty: number;
  equipped_slot: string | null;
  durability: number | null;
  durability_max: number | null;
  upgrade_accuracy: number;
  upgrade_magazine: number;
  upgrade_range: number;
  upgrade_damage: number;
  rounds: number;
  quality?: string | null;
}

const SELECT_SQL =
  `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
   FROM inventory WHERE character_id = ? ORDER BY id`;

function toRow(r: Row): InventoryRow {
  return {
    id: r.id,
    itemId: r.item_id,
    qty: r.qty,
    equippedSlot: r.equipped_slot as EquipSlot | null,
    durability: r.durability,
    durabilityMax: r.durability_max,
    upgradeAccuracy: r.upgrade_accuracy,
    upgradeMagazine: r.upgrade_magazine,
    upgradeRange: r.upgrade_range,
    upgradeDamage: r.upgrade_damage,
    rounds: r.rounds ?? 0,
    quality: normalizeQuality(r.quality),
  };
}

export function getInventory(db: Database.Database): InventoryRow[] {
  return (db.prepare(SELECT_SQL).all(activeCharacterId(db)) as Row[]).map(toRow);
}

// Item definitions live in gameData, not in the database.
export function getItemById(
  gameData: { items: { items: Item[] } },
  itemId: string,
): Item | undefined {
  return gameData.items.items.find((i) => i.id === itemId);
}

// Adds qty of itemId. If an unequipped stack of the same item exists, grows it;
// otherwise creates a new row. Equipped rows are never merged into.
// v0.2-C1a: `quests` is optional and only passed by callers that want the
// fetch-objective hook to fire (battle loot, shop purchases, direct grants).
export function addItem(
  db: Database.Database,
  itemId: string,
  qty: number,
  equippedSlot: EquipSlot | null = null,
  quests: Quest[] = [],
  // v0.5: weapons/armor carry per-instance condition and must not merge.
  unique = false,
  // v0.6: instance quality; crafted/shop callers omit it and get common.
  quality: ItemQuality = 'common',
): InventoryRow {
  let row: InventoryRow;
  const characterId = activeCharacterId(db);
  if (equippedSlot === null && !unique) {
    const existing = db
      .prepare(
        'SELECT id FROM inventory WHERE character_id = ? AND item_id = ? AND equipped_slot IS NULL AND quality = ?',
      )
      .get(characterId, itemId, quality) as { id: number } | undefined;
    if (existing) {
      db.prepare('UPDATE inventory SET qty = qty + ? WHERE id = ?').run(qty, existing.id);
      row = toRow(
        db
          .prepare(
            `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
                    upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
             FROM inventory WHERE id = ?`,
          )
          .get(existing.id) as Row,
      );
      if (quests.length > 0) onItemAdded(db, itemId, qty, quests);
      return row;
    }
  }
  const res = db
    .prepare(
      'INSERT INTO inventory (character_id, item_id, qty, equipped_slot, quality) VALUES (?, ?, ?, ?, ?)',
    )
    .run(characterId, itemId, qty, equippedSlot, quality);
  row = toRow(
    db
      .prepare(
        `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
                upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
         FROM inventory WHERE id = ?`,
      )
      .get(res.lastInsertRowid) as Row,
  );
  if (quests.length > 0) onItemAdded(db, itemId, qty, quests);
  return row;
}

/**
 * Inserts one inventory row with explicit instance fields. Used when market
 * transfers must preserve condition, upgrades, quality or partial ammo rounds
 * instead of creating a fresh definition with default metadata.
 */
export function addItemInstance(
  db: Database.Database,
  itemId: string,
  qty: number,
  meta: InventoryInstanceMeta = {},
  quests: Quest[] = [],
): InventoryRow {
  const characterId = activeCharacterId(db);
  const res = db
    .prepare(
      `INSERT INTO inventory
         (character_id, item_id, qty, equipped_slot, durability, durability_max,
          upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      characterId,
      itemId,
      qty,
      meta.durability ?? null,
      meta.durabilityMax ?? null,
      meta.upgradeAccuracy ?? 0,
      meta.upgradeMagazine ?? 0,
      meta.upgradeRange ?? 0,
      meta.upgradeDamage ?? 0,
      meta.rounds ?? 0,
      normalizeQuality(meta.quality),
    );
  const row = toRow(
    db
      .prepare(
        `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
                upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
         FROM inventory WHERE id = ?`,
      )
      .get(res.lastInsertRowid) as Row,
  );
  if (quests.length > 0) onItemAdded(db, itemId, qty, quests);
  return row;
}

// Decreases qty; removes the row when it reaches zero.
export function removeItem(db: Database.Database, inventoryId: number, qty: number): void {
  const row = db
    .prepare('SELECT qty FROM inventory WHERE id = ? AND character_id = ?')
    .get(inventoryId, activeCharacterId(db)) as { qty: number } | undefined;
  if (!row) return;
  const left = row.qty - qty;
  if (left <= 0) {
    db.prepare('DELETE FROM inventory WHERE id = ?').run(inventoryId);
  } else {
    db.prepare('UPDATE inventory SET qty = ? WHERE id = ?').run(left, inventoryId);
  }
}

// v0.5-fix: rewrites an ammo row after rounds were spent. `qty` counts packs,
// `rounds` is the last partially spent pack (0 = full).
export function setItemRounds(
  db: Database.Database,
  inventoryId: number,
  qty: number,
  rounds: number,
): void {
  if (qty <= 0) {
    db.prepare('DELETE FROM inventory WHERE id = ? AND character_id = ?').run(
      inventoryId,
      activeCharacterId(db),
    );
    return;
  }
  db.prepare('UPDATE inventory SET qty = ?, rounds = ? WHERE id = ? AND character_id = ?').run(
    qty,
    rounds,
    inventoryId,
    activeCharacterId(db),
  );
}

// v0.6-LAN3: total stack count of an item, and a stack-consuming helper used by
// contracts and city services. Equipped rows are skipped for stack goods; the
// caller decides whether an equipped item is legal.
export function countItem(db: Database.Database, itemId: string): number {
  const row = db
    .prepare(
      'SELECT COALESCE(SUM(qty), 0) AS total FROM inventory WHERE character_id = ? AND item_id = ? AND equipped_slot IS NULL',
    )
    .get(activeCharacterId(db), itemId) as { total: number };
  return row.total;
}

export function consumeItem(db: Database.Database, itemId: string, qty: number): number {
  if (qty <= 0) return 0;
  const rows = db
    .prepare(
      `SELECT id, qty FROM inventory
       WHERE character_id = ? AND item_id = ? AND equipped_slot IS NULL ORDER BY id`,
    )
    .all(activeCharacterId(db), itemId) as Array<{ id: number; qty: number }>;
  let left = qty;
  for (const row of rows) {
    if (left <= 0) break;
    const take = Math.min(left, row.qty);
    removeItem(db, row.id, take);
    left -= take;
  }
  return qty - left;
}

// Requirement check for weapon/armor against the character's stats.
export function canEquip(character: Character, item: Item): EquipCheck {
  if (item.type !== 'weapon' && item.type !== 'armor' && item.type !== 'backpack') {
    return { ok: false, missing: { not_equippable: true } };
  }
  const missing: Record<string, { need: number; have: number } | true> = {};
  const req = item.requirements as Record<string, number | string | undefined>;
  for (const key of ['level', 'str', 'agi', 'int', 'end', 'per', 'intel']) {
    const need = req[key];
    if (typeof need !== 'number') continue;
    const have = (character as unknown as Record<string, number>)[key];
    if (have < need) missing[key] = { need, have };
  }
  const profession = req.profession;
  if (typeof profession === 'string' && character.profession !== profession) {
    missing.profession = true;
  }
  return Object.keys(missing).length > 0 ? { ok: false, missing } : { ok: true };
}

export type EquipResult =
  | { ok: true; row: InventoryRow }
  | { ok: false; error: 'not_found' | 'not_equippable' }
  | { ok: false; error: 'requirements_not_met'; missing: Record<string, { need: number; have: number }> };

// Equips the inventory row into its slot; whatever was equipped there is
// swapped out (equipped_slot = NULL).
export function equipItem(
  db: Database.Database,
  character: Character,
  inventoryId: number,
  gameData: { items: { items: Item[] } },
): EquipResult {
  const row = db
    .prepare(
      `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
              upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
       FROM inventory WHERE id = ? AND character_id = ?`,
    )
    .get(inventoryId, activeCharacterId(db)) as Row | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  const item = getItemById(gameData, row.item_id);
  if (!item) return { ok: false, error: 'not_found' };
  const check = canEquip(character, item);
  if (!check.ok) {
    if ('not_equippable' in check.missing) return { ok: false, error: 'not_equippable' };
    return { ok: false, error: 'requirements_not_met', missing: check.missing as Record<string, { need: number; have: number }> };
  }
  // Reached only for weapon/armor/backpack.
  const slot: EquipSlot =
    item.type === 'weapon'
      ? 'weapon'
      : item.type === 'backpack'
        ? 'backpack'
        : (item as { slot: EquipSlot }).slot;
  const characterId = activeCharacterId(db);
  const apply = db.transaction(() => {
    db.prepare(
      'UPDATE inventory SET equipped_slot = NULL WHERE character_id = ? AND equipped_slot = ?',
    ).run(characterId, slot);
    db.prepare('UPDATE inventory SET equipped_slot = ? WHERE id = ?').run(slot, inventoryId);
  });
  apply();
  return { ok: true, row: toRow({ ...row, equipped_slot: slot }) };
}

export function unequipItem(
  db: Database.Database,
  inventoryId: number,
): { ok: true } | { ok: false; error: 'not_found' | 'not_equipped' } {
  const row = db
    .prepare('SELECT equipped_slot FROM inventory WHERE id = ? AND character_id = ?')
    .get(inventoryId, activeCharacterId(db)) as { equipped_slot: string | null } | undefined;
  if (!row) return { ok: false, error: 'not_found' };
  if (row.equipped_slot === null) return { ok: false, error: 'not_equipped' };
  db.prepare('UPDATE inventory SET equipped_slot = NULL WHERE id = ?').run(inventoryId);
  return { ok: true };
}

export function getEquipped(db: Database.Database): EquippedEntry[] {
  const rows = db
    .prepare(
      `SELECT id, item_id, qty, equipped_slot, durability, durability_max,
              upgrade_accuracy, upgrade_magazine, upgrade_range, upgrade_damage, rounds, quality
       FROM inventory
       WHERE character_id = ? AND equipped_slot IS NOT NULL`,
    )
    .all(activeCharacterId(db)) as Row[];
  return rows.map((r) => ({
    slot: r.equipped_slot as EquipSlot,
    inventoryId: r.id,
    itemId: r.item_id,
    durability: r.durability,
    durabilityMax: r.durability_max,
    upgradeAccuracy: r.upgrade_accuracy,
    upgradeMagazine: r.upgrade_magazine,
    upgradeRange: r.upgrade_range,
    upgradeDamage: r.upgrade_damage,
    quality: normalizeQuality(r.quality),
  }));
}

export function setItemCondition(
  db: Database.Database,
  inventoryId: number,
  durability: number,
  durabilityMax: number,
): void {
  db.prepare(
    'UPDATE inventory SET durability = ?, durability_max = ? WHERE id = ? AND character_id = ?',
  ).run(durability, durabilityMax, inventoryId, activeCharacterId(db));
}

export function setItemUpgrade(
  db: Database.Database,
  inventoryId: number,
  stat: 'accuracy' | 'magazine' | 'range' | 'damage',
  level: number,
): void {
  const column =
    stat === 'accuracy'
      ? 'upgrade_accuracy'
      : stat === 'magazine'
        ? 'upgrade_magazine'
        : stat === 'damage'
          ? 'upgrade_damage'
          : 'upgrade_range';
  db.prepare(
    `UPDATE inventory SET ${column} = ? WHERE id = ? AND character_id = ?`,
  ).run(level, inventoryId, activeCharacterId(db));
}
