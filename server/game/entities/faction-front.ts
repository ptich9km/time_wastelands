// v0.31: front tokens and faction heat.
//
// Front tokens are the only currency for faction one-shot weapon blueprints
// above tier 2: killing a faction's patrol pays the factions that hunt it.
// Heat is the separate "how hard they hunt you" counter: it scales road
// encounters and the patrol pack size, and decays one point per game day
// (one shop restock window = 15 real minutes).

import type Database from 'better-sqlite3';
import { activeCharacterId } from '../../db/context';

export const GAME_DAY_MS = 15 * 60 * 1000;

export function addFrontTokens(
  db: Database.Database,
  factionId: string,
  amount = 1,
): void {
  if (amount <= 0) return;
  db.prepare(
    `INSERT INTO character_front_tokens (character_id, faction_id, amount)
     VALUES (?, ?, ?)
     ON CONFLICT(character_id, faction_id) DO UPDATE SET
       amount = character_front_tokens.amount + excluded.amount`,
  ).run(activeCharacterId(db), factionId, amount);
}

export function getFrontTokens(db: Database.Database): Record<string, number> {
  const rows = db
    .prepare(
      'SELECT faction_id, amount FROM character_front_tokens WHERE character_id = ?',
    )
    .all(activeCharacterId(db)) as { faction_id: string; amount: number }[];
  return Object.fromEntries(rows.map((row) => [row.faction_id, row.amount]));
}

/** Spends tokens atomically; false when the character cannot afford it. */
export function spendFrontTokens(
  db: Database.Database,
  factionId: string,
  amount: number,
): boolean {
  if (amount <= 0) return true;
  const apply = db.transaction((): boolean => {
    const row = db
      .prepare(
        'SELECT amount FROM character_front_tokens WHERE character_id = ? AND faction_id = ?',
      )
      .get(activeCharacterId(db), factionId) as { amount: number } | undefined;
    if (!row || row.amount < amount) return false;
    db.prepare(
      'UPDATE character_front_tokens SET amount = amount - ? WHERE character_id = ? AND faction_id = ?',
    ).run(amount, activeCharacterId(db), factionId);
    return true;
  });
  return apply();
}

export function addHeat(db: Database.Database, factionId: string, amount = 1): void {
  if (amount <= 0) return;
  db.prepare(
    `INSERT INTO character_faction_heat (character_id, faction_id, heat, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(character_id, faction_id) DO UPDATE SET
       heat = character_faction_heat.heat + excluded.heat,
       updated_at = excluded.updated_at`,
  ).run(activeCharacterId(db), factionId, amount, new Date().toISOString());
}

/**
 * Reads heat and applies lazy decay: one point per elapsed game day. The
 * remaining fraction of a day is preserved by moving `updated_at` forward by
 * exactly the decayed number of days.
 */
export function getHeat(db: Database.Database, now = Date.now()): Record<string, number> {
  const rows = db
    .prepare(
      'SELECT faction_id, heat, updated_at FROM character_faction_heat WHERE character_id = ?',
    )
    .all(activeCharacterId(db)) as {
    faction_id: string;
    heat: number;
    updated_at: string;
  }[];
  const result: Record<string, number> = {};
  for (const row of rows) {
    const stored = Date.parse(row.updated_at);
    const elapsed = Number.isFinite(stored) ? now - stored : 0;
    const days = elapsed > 0 ? Math.floor(elapsed / GAME_DAY_MS) : 0;
    if (days <= 0) {
      result[row.faction_id] = row.heat;
      continue;
    }
    const heat = Math.max(0, row.heat - days);
    const updatedAt = new Date(stored + days * GAME_DAY_MS).toISOString();
    db.prepare(
      'UPDATE character_faction_heat SET heat = ?, updated_at = ? WHERE character_id = ? AND faction_id = ?',
    ).run(heat, updatedAt, activeCharacterId(db), row.faction_id);
    result[row.faction_id] = heat;
  }
  return result;
}

/** How many patrol members answer the call at this heat level (1-4). */
export function heatPackSize(heat: number): number {
  if (heat >= 10) return 4;
  if (heat >= 6) return 3;
  if (heat >= 3) return 2;
  return 1;
}

/** Extra road-encounter chance from heat, capped so roads never become walls. */
export function heatEncounterChance(base: number, totalHeat: number): number {
  return Math.min(0.65, base + Math.max(0, totalHeat) * 0.015);
}
