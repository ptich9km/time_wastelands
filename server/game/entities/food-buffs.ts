// v0.70: persistent cooked-food buffs. One row per character: eating another
// dish overwrites it, so two food buffs can never stack. The buff ticks in real
// time and is expired lazily on read.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';
import {
  STAT_BONUS_KEYS,
  addStatBonuses,
  emptyStatBonuses,
  type StatBonusTotals,
} from '../items/stat-bonuses';

export interface FoodBuffRow {
  characterId: number;
  itemId: string;
  stats: StatBonusTotals;
  hpFlat: number;
  apFlat: number;
  startedAt: string;
  expiresAt: string;
}

export interface ActiveFoodBuff extends FoodBuffRow {
  kind: 'food';
  nameKey: string;
  iconImage?: string;
  remainingSeconds: number;
}

export interface FoodBuffBonuses {
  active: ActiveFoodBuff | null;
  stats: StatBonusTotals;
  hpFlat: number;
  apFlat: number;
}

function zeroBonuses(): FoodBuffBonuses {
  return { active: null, stats: emptyStatBonuses(), hpFlat: 0, apFlat: 0 };
}

function parseStats(raw: string): StatBonusTotals {
  const totals = emptyStatBonuses();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const key of STAT_BONUS_KEYS) {
      const value = parsed[key];
      if (typeof value === 'number' && Number.isFinite(value)) totals[key] = value;
    }
  } catch {
    // A broken row acts like no buff rather than crashing the sheet.
  }
  return totals;
}

/** Removes an expired buff row. Safe to call on every read. */
export function clearExpiredFoodBuff(
  db: Database.Database,
  characterId: number,
  now: number = Date.now(),
): void {
  db.prepare(
    'DELETE FROM character_buffs WHERE character_id = ? AND expires_at <= ?',
  ).run(characterId, new Date(now).toISOString());
}

export function getFoodBuffRow(
  db: Database.Database,
  characterId: number,
  now: number = Date.now(),
): FoodBuffRow | null {
  clearExpiredFoodBuff(db, characterId, now);
  const row = db
    .prepare(
      `SELECT character_id, item_id, stats_json, hp_flat, ap_flat, started_at, expires_at
       FROM character_buffs WHERE character_id = ? AND kind = 'food'`,
    )
    .get(characterId) as
    | {
        character_id: number;
        item_id: string;
        stats_json: string;
        hp_flat: number;
        ap_flat: number;
        started_at: string;
        expires_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    characterId: row.character_id,
    itemId: row.item_id,
    stats: parseStats(row.stats_json),
    hpFlat: row.hp_flat,
    apFlat: row.ap_flat,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
  };
}

export function toActiveFoodBuff(
  row: FoodBuffRow,
  items: Item[] = [],
  now: number = Date.now(),
): ActiveFoodBuff {
  const item = items.find((entry) => entry.id === row.itemId);
  const remainingSeconds = Math.max(
    0,
    Math.ceil((Date.parse(row.expiresAt) - now) / 1000),
  );
  return {
    ...row,
    kind: 'food',
    nameKey: item?.nameKey ?? `item.${row.itemId}.name`,
    ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
    remainingSeconds,
  };
}

/**
 * Applies a dish's food buff. Any previous food buff is removed first: one dish
 * replaces another instead of stacking, even if the new duration is shorter.
 */
export function applyFoodBuff(
  db: Database.Database,
  characterId: number,
  item: Item,
  now: number = Date.now(),
): ActiveFoodBuff | null {
  if (item.type !== 'consumable' || !item.effect.foodBuff) return null;
  const buff = item.effect.foodBuff;
  const stats = addStatBonuses(emptyStatBonuses(), buff.stats);
  const startedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + buff.durationSeconds * 1000).toISOString();
  db.prepare(
    `INSERT INTO character_buffs
       (character_id, kind, item_id, stats_json, hp_flat, ap_flat, started_at, expires_at)
     VALUES (?, 'food', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       kind = 'food',
       item_id = excluded.item_id,
       stats_json = excluded.stats_json,
       hp_flat = excluded.hp_flat,
       ap_flat = excluded.ap_flat,
       started_at = excluded.started_at,
       expires_at = excluded.expires_at`,
  ).run(
    characterId,
    item.id,
    JSON.stringify(stats),
    buff.hpFlat ?? 0,
    buff.apFlat ?? 0,
    startedAt,
    expiresAt,
  );
  return toActiveFoodBuff(
    {
      characterId,
      itemId: item.id,
      stats,
      hpFlat: buff.hpFlat ?? 0,
      apFlat: buff.apFlat ?? 0,
      startedAt,
      expiresAt,
    },
    [item],
    now,
  );
}

/** Bonuses the character sheet, inventory capacity and battle should add. */
export function getFoodBuffBonuses(
  db: Database.Database,
  characterId: number,
  items: Item[] = [],
  now: number = Date.now(),
): FoodBuffBonuses {
  const row = getFoodBuffRow(db, characterId, now);
  if (!row) return zeroBonuses();
  return {
    active: toActiveFoodBuff(row, items, now),
    stats: row.stats,
    hpFlat: row.hpFlat,
    apFlat: row.apFlat,
  };
}
