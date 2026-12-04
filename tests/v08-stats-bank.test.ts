// v0.8: free stat-point spending and partial bank stacks.

import { describe, expect, it, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { getBank, depositInventoryItem, withdrawBankItem } from '../server/db/bank-repo';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter, getCharacter } from '../server/db/character-repo';
import { characterRoutes } from '../server/api/character';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
let db: Database.Database | null = null;
let app: FastifyInstance | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
  db?.close();
  db = null;
});

function makeDb(): Database.Database {
  const database = openDb(':memory:');
  createCharacter(database, {
    name: 'Тест',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return database;
}

describe('v0.8 free stat points', () => {
  it('spends one or more points and rejects an oversized spend', async () => {
    db = makeDb();
    updateCharacter(db, { id: 1, level: 2, stat_points: 5 });
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(characterRoutes);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/character/stats',
      payload: { stat: 'str', amount: 2 },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().character.str).toBe(5);
    expect(ok.json().character.stat_points).toBe(3);

    const tooMany = await app.inject({
      method: 'POST',
      url: '/api/character/stats',
      payload: { stat: 'str', amount: 4 },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('no_stat_points');

    const view = await app.inject({ method: 'GET', url: '/api/character' });
    expect(view.statusCode).toBe(200);
    expect(view.json().character.stat_points).toBe(3);
    expect(view.json().character.statBreakdown.str.total).toBe(5);
  });
});

describe('v0.8 item stat bonuses', () => {
  it('adds equipped item stats to the sheet and breakdown', async () => {
    db = makeDb();
    const leather = gameData.items.items.find((item) => item.id === 'leather_jacket')!;
    gameData.items.items.push({
      ...leather,
      id: 'stat_test_jacket',
      nameKey: leather.nameKey,
      descriptionKey: leather.descriptionKey,
      statBonuses: { str: 2, end: 1 },
    } as typeof leather);
    const row = addItem(db, 'stat_test_jacket', 1, null, [], true);
    const equipped = equipItem(db, getCharacter(db)!, row.id, gameData);
    expect(equipped.ok).toBe(true);

    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(characterRoutes);
    const view = await app.inject({ method: 'GET', url: '/api/character' });
    const character = view.json().character;
    expect(character.str).toBe(5);
    expect(character.end).toBe(4);
    expect(character.statBreakdown.str.equipment).toBe(2);
    expect(character.statBreakdown.end.equipment).toBe(1);
    expect(character.statBreakdown.str.total).toBe(5);
  });
});

describe('v0.8 partial bank stacks', () => {
  it('deposits and withdraws part of a normal stack', () => {
    db = makeDb();
    const row = addItem(db, 'scrap_metal', 5);
    const first = depositInventoryItem(db, row.id, 2);
    expect(first.ok).toBe(true);
    expect(getInventory(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(3);
    expect(getBank(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(2);

    const bankId = first.ok ? first.bankId : 0;
    const back = withdrawBankItem(db, bankId, 1);
    expect(back.ok).toBe(true);
    expect(getBank(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(1);
    const total = getInventory(db)
      .filter((entry) => entry.itemId === 'scrap_metal')
      .reduce((sum, entry) => sum + entry.qty, 0);
    expect(total).toBe(4);
  });

  it('keeps loose ammo rounds intact when splitting packs', () => {
    db = makeDb();
    const row = addItem(db, 'ammo_light', 4);
    db.prepare('UPDATE inventory SET rounds = 9 WHERE id = ?').run(row.id);
    const deposited = depositInventoryItem(db, row.id, 2, 10);
    expect(deposited.ok).toBe(true);
    const inv = getInventory(db).find((entry) => entry.itemId === 'ammo_light')!;
    const bank = getBank(db).find((entry) => entry.itemId === 'ammo_light')!;
    expect((bank.qty - 1) * 10 + (bank.rounds || 10) + (inv.qty - 1) * 10 + (inv.rounds || 10)).toBe(39);
  });

  it('rejects a quantity greater than the stack', () => {
    db = makeDb();
    const row = addItem(db, 'wood', 3);
    expect(depositInventoryItem(db, row.id, 4)).toMatchObject({
      ok: false,
      error: 'invalid_qty',
    });
  });
});
