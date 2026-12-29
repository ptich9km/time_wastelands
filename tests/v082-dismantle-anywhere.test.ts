// v0.82: dismantling is a field action and must work outside workshops.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { addItem } from '../server/db/inventory-repo';
import { updateCharacter } from '../server/db/character-repo';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

describe('v0.82 dismantle anywhere', () => {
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

  it('allows dismantling on the road and reports it in workshop state', async () => {
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const pipe = addItem(app.db, 'rusty_pipe', 1, null, [], true);
    const state = await app.inject({ method: 'GET', url: '/api/inventory' });
    expect(state.statusCode).toBe(200);
    expect(state.json().workshop.canDismantle).toBe(true);

    const res = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: pipe.id },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().dismantled).toEqual({ itemId: 'rusty_pipe', qty: 1 });
    expect(res.json().yield.length).toBeGreaterThan(0);
    const after = await app.inject({ method: 'GET', url: '/api/inventory' });
    const stillThere = after
      .json()
      .items.some((entry: { inventoryId: number }) => entry.inventoryId === pipe.id);
    expect(stillThere).toBe(false);
  });

  // v1.88: a pile is salvaged in one request, not one click per unit.
  it('salvages a whole stack in one request and clamps to the stack size', async () => {
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const stack = addItem(app.db, 'medkit', 5);
    // addItem merges into the starter kit's own medkit row, so the real pile is
    // whatever that row now holds.
    const startQty = stack.qty;
    expect(startQty).toBeGreaterThanOrEqual(5);

    const before = await app.inject({ method: 'GET', url: '/api/inventory' });
    const threadBefore = before
      .json()
      .items.reduce(
        (sum: number, entry: { itemId: string; qty: number }) =>
          sum + (entry.itemId === 'thread' ? entry.qty : 0),
        0,
      );

    const partial = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: stack.id, qty: 2 },
    });
    expect(partial.statusCode, partial.body).toBe(200);
    expect(partial.json().dismantled).toEqual({ itemId: 'medkit', qty: 2 });
    // The yield is the single-unit table multiplied by the batch.
    const perUnit = partial.json().yield.find((y: { itemId: string }) => y.itemId === 'thread');
    expect(perUnit.qty).toBe(2 * 2);
    const afterPartial = await app.inject({ method: 'GET', url: '/api/inventory' });
    expect(
      afterPartial
        .json()
        .items.find((entry: { inventoryId: number }) => entry.inventoryId === stack.id).qty,
    ).toBe(startQty - 2);

    // More than the stack holds: the row is drained, nothing else breaks.
    const greedy = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: stack.id, qty: 99 },
    });
    expect(greedy.statusCode, greedy.body).toBe(200);
    expect(greedy.json().dismantled).toEqual({ itemId: 'medkit', qty: startQty - 2 });
    expect(greedy.json().requested).toBe(99);
    const after = await app.inject({ method: 'GET', url: '/api/inventory' });
    expect(
      after
        .json()
        .items.some((entry: { inventoryId: number }) => entry.inventoryId === stack.id),
    ).toBe(false);
    const threadAfter = after
      .json()
      .items.reduce(
        (sum: number, entry: { itemId: string; qty: number }) =>
          sum + (entry.itemId === 'thread' ? entry.qty : 0),
        0,
      );
    expect(threadAfter).toBe(threadBefore + 2 * 2 + (startQty - 2) * 2);
  });

  it('still rejects equipped gear and non-dismantlable resources', async () => {
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const state = await app.inject({ method: 'GET', url: '/api/inventory' });
    const equipped = state.json().items.find(
      (entry: { equippedSlot: string | null }) => entry.equippedSlot !== null,
    );
    expect(equipped).toBeTruthy();
    const equippedRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: equipped.inventoryId },
    });
    expect(equippedRes.statusCode).toBe(400);
    expect(equippedRes.json().error).toBe('equipped');

    const scrap = addItem(app.db, 'scrap_metal', 1);
    const scrapRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: scrap.id },
    });
    expect(scrapRes.statusCode).toBe(400);
    expect(scrapRes.json().error).toBe('not_dismantlable');
  });

  it('dismantles misc junk/supplies and every ammo type, including partial packs', async () => {
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const targets = [
      'chemicals',
      'old_coin',
      'energy_cell',
      'rat_pelt',
      'ammo_light',
      'ammo_medium',
      'ammo_heavy',
      'ammo_rocket',
      'ammo_energy',
      'ammo_flare',
      'ammo_ap',
      'ammo_rail',
      'ammo_incendiary',
    ];
    for (const itemId of targets) {
      const row = addItem(app.db, itemId, 1);
      const res = await app.inject({
        method: 'POST',
        url: '/api/inventory/dismantle',
        payload: { inventoryId: row.id },
      });
      expect(res.statusCode, `${itemId}: ${res.body}`).toBe(200);
      expect(res.json().yield.length, itemId).toBeGreaterThan(0);
    }

    const partial = addItem(app.db, 'ammo_medium', 2);
    app.db.prepare('UPDATE inventory SET rounds = 12 WHERE id = ?').run(partial.id);
    const partialRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/dismantle',
      payload: { inventoryId: partial.id, qty: 2 },
    });
    expect(partialRes.statusCode, partialRes.body).toBe(200);
    expect(partialRes.json().dismantled).toEqual({ itemId: 'ammo_medium', qty: 2 });
    expect(partialRes.json().yield.length).toBeGreaterThan(0);
  });
});
