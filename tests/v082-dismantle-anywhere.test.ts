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
});
