// v0.22: discarding backpack items. Dropped goods disappear immediately and
// equipped gear must be taken off first.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { addItem } from '../server/db/inventory-repo';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

describe('v0.22 inventory drop', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(inventoryRoutes);
    createCharacter(app.db, {
      name: 'Мусорщик',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  async function inventory() {
    const res = await app.inject({ method: 'GET', url: '/api/inventory' });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  it('drops part of a resource stack and removes the rest later', async () => {
    addItem(app.db, 'wood', 7);
    const before = (await inventory()).items.find(
      (entry: { itemId: string }) => entry.itemId === 'wood',
    );
    expect(before.qty).toBeGreaterThanOrEqual(7);

    const drop = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: before.inventoryId, qty: 3 },
    });
    expect(drop.statusCode).toBe(200);
    expect(drop.json().dropped).toEqual({ itemId: 'wood', qty: 3 });

    const after = (await inventory()).items.find(
      (entry: { itemId: string }) => entry.itemId === 'wood',
    );
    expect(after.qty).toBe(before.qty - 3);

    const rest = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: before.inventoryId, qty: after.qty },
    });
    expect(rest.statusCode).toBe(200);
    expect(
      (await inventory()).items.find(
        (entry: { itemId: string }) => entry.itemId === 'wood',
      ),
    ).toBeUndefined();
  });

  it('drops the whole row when qty is omitted', async () => {
    addItem(app.db, 'sulfur', 5);
    const row = (await inventory()).items.find(
      (entry: { itemId: string }) => entry.itemId === 'sulfur',
    );
    const drop = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: row.inventoryId },
    });
    expect(drop.statusCode).toBe(200);
    expect(drop.json().dropped.qty).toBe(row.qty);
    expect(
      (await inventory()).items.find(
        (entry: { itemId: string }) => entry.itemId === 'sulfur',
      ),
    ).toBeUndefined();
  });

  // v1.78: a personal (soulbound) item is still the owner's property — they may
  // throw it away. Trade, shop sale and salvage stay locked, dropping does not.
  it('drops an unequipped soulbound item', async () => {
    const jacket = addItem(app.db, 'leather_jacket', 1, null, [], true);
    app.db
      .prepare("UPDATE inventory SET bound_to = 'Мусорщик' WHERE id = ?")
      .run(jacket.id);

    const res = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: jacket.id },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().dropped).toEqual({ itemId: 'leather_jacket', qty: 1 });
    expect(
      (await inventory()).items.find(
        (entry: { inventoryId: number }) => entry.inventoryId === jacket.id,
      ),
    ).toBeUndefined();
  });

  it('refuses equipped gear, invalid quantities and missing rows', async () => {
    const state = await inventory();
    const equipped = state.items.find(
      (entry: { equippedSlot: string | null }) => entry.equippedSlot !== null,
    );
    const equippedDrop = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: equipped.inventoryId },
    });
    expect(equippedDrop.statusCode).toBe(400);
    expect(equippedDrop.json().error).toBe('equipped');

    addItem(app.db, 'wood', 2);
    const wood = (await inventory()).items.find(
      (entry: { itemId: string }) => entry.itemId === 'wood',
    );
    for (const qty of [0, -1, 1.5, wood.qty + 1]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/inventory/drop',
        payload: { inventoryId: wood.inventoryId, qty },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('invalid_qty');
    }

    const missing = await app.inject({
      method: 'POST',
      url: '/api/inventory/drop',
      payload: { inventoryId: 999999 },
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toBe('not_found');
  });
});
