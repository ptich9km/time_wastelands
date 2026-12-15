// v0.44: admin maintenance (backups, wipes, character restore).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { createCharacter } from '../server/game/entities/character';
import { registerAccount } from '../server/auth/accounts';
import { addItem } from '../server/db/inventory-repo';
import {
  backupCharacters,
  backupFull,
  restoreCharacters,
  wipeEconomy,
  wipeFull,
} from '../server/admin/maintenance';
import { ensureAgentTick } from '../server/game/world/agents';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));

let db: Database.Database;
let dir: string;
let accountId: number;
let characterId: number;

beforeEach(() => {
  db = openDb(':memory:');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-admin-'));
  const account = registerAccount(db, 'admin-test', 'secret1');
  if (!account.ok) throw new Error('account failed');
  accountId = account.account.id;
  const character = createCharacter(db, {
    name: 'Админ-тест',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    accountId,
  });
  characterId = character.id;
  addItem(db, 'scrap_metal', 5);
  db.prepare('UPDATE characters SET money = 500 WHERE id = ?').run(characterId);
  db.prepare(
    `INSERT INTO sessions (token, account_id, character_id, last_seen_at)
     VALUES ('admin-token', ?, ?, datetime('now'))`,
  ).run(accountId, characterId);
  ensureAgentTick(db, gameData, 1_000, () => 0.5);
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function rows(sql: string): number {
  return (db.prepare(sql).get() as { c: number }).c;
}

describe('admin maintenance', () => {
  it('writes a full backup that opens with the same accounts and characters', () => {
    const file = backupFull(db, dir);
    expect(fs.existsSync(file)).toBe(true);
    const copy = new Database(file, { readonly: true });
    try {
      expect(
        (copy.prepare('SELECT COUNT(*) AS c FROM accounts').get() as { c: number }).c,
      ).toBe(1);
      expect(
        (copy.prepare('SELECT COUNT(*) AS c FROM characters').get() as { c: number }).c,
      ).toBe(1);
    } finally {
      copy.close();
    }
  });

  it('keeps only character data in the character backup', () => {
    const file = backupCharacters(db, dir);
    const copy = new Database(file, { readonly: true });
    try {
      const count = (table: string): number =>
        (copy.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;
      expect(count('accounts')).toBe(1);
      expect(count('characters')).toBe(1);
      expect(count('inventory')).toBeGreaterThan(0);
      expect(count('shop_lots')).toBe(0);
      expect(count('world_agents')).toBe(0);
    } finally {
      copy.close();
    }
  });

  it('economy wipe keeps accounts and progression but clears goods and bots', () => {
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('shop_offer_last:zarya_shop', '1')").run();
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('agent_ambush:1:1', '1')").run();
    wipeEconomy(db);
    expect(rows('SELECT COUNT(*) AS c FROM accounts')).toBe(1);
    expect(rows('SELECT COUNT(*) AS c FROM characters')).toBe(1);
    expect(rows('SELECT COUNT(*) AS c FROM sessions')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM inventory')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM shop_lots')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM world_agents')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM skills')).toBeGreaterThan(0);
    expect(rows("SELECT COUNT(*) AS c FROM meta WHERE key LIKE 'shop_offer_last:%'")).toBe(0);
    expect(rows("SELECT COUNT(*) AS c FROM meta WHERE key LIKE 'agent_ambush:%'")).toBe(0);
    const character = db
      .prepare('SELECT money FROM characters WHERE id = ?')
      .get(characterId) as { money: number };
    expect(character.money).toBe(0);
  });

  it('economy wipe re-grants the recovery kit to characters past wake_up', () => {
    db.prepare(
      `INSERT INTO character_quests (character_id, quest_id, status, progress_json)
       VALUES (?, 'wake_up', 'turned_in', '{}')`,
    ).run(characterId);
    wipeEconomy(db);
    const kit = db
      .prepare(
        `SELECT item_id, qty, equipped_slot FROM inventory
         WHERE character_id = ? ORDER BY item_id`,
      )
      .all(characterId) as Array<{
      item_id: string;
      qty: number;
      equipped_slot: string | null;
    }>;
    const byItem = new Map(kit.map((row) => [row.item_id, row]));
    expect(byItem.get('rusty_pipe')).toMatchObject({ qty: 1, equipped_slot: 'weapon' });
    expect(byItem.get('leather_jacket')).toMatchObject({
      qty: 1,
      equipped_slot: 'jacket',
    });
    expect(byItem.get('duffel_bag')).toMatchObject({
      qty: 1,
      equipped_slot: 'backpack',
    });
    expect(byItem.get('bandage')).toMatchObject({ qty: 3, equipped_slot: null });
  });

  it('full wipe keeps accounts and removes characters and sessions', () => {
    wipeFull(db);
    expect(rows('SELECT COUNT(*) AS c FROM accounts')).toBe(1);
    expect(rows('SELECT COUNT(*) AS c FROM characters')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM sessions')).toBe(0);
    expect(rows('SELECT COUNT(*) AS c FROM inventory')).toBe(0);
  });

  it('restores characters from a character backup and drops sessions', () => {
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('strategy_tick_at', '111')").run();
    const file = backupCharacters(db, dir);
    db.prepare("UPDATE meta SET value = '222' WHERE key = 'strategy_tick_at'").run();
    const second = createCharacter(db, {
      name: 'Второй',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
      accountId,
    });
    db.prepare('DELETE FROM inventory WHERE character_id = ?').run(characterId);
    restoreCharacters(db, file);
    expect(rows('SELECT COUNT(*) AS c FROM sessions')).toBe(0);
    expect(rows(`SELECT COUNT(*) AS c FROM characters WHERE id = ${second.id}`)).toBe(0);
    expect(
      rows(`SELECT COUNT(*) AS c FROM inventory WHERE character_id = ${characterId}`),
    ).toBeGreaterThan(0);
    // World timers stay live: restoring characters must not roll the strategic
    // clock back to the backup snapshot.
    expect(
      db.prepare("SELECT value FROM meta WHERE key = 'strategy_tick_at'").get() as {
        value: string;
      },
    ).toEqual({ value: '222' });
  });
});
