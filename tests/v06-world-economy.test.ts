// v0.6-LAN3: city bank, repeatable contracts/caravan routes and world events.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { deleteCharacter, updateCharacter } from '../server/db/character-repo';
import { bankRoutes } from '../server/api/bank';
import { contractRoutes } from '../server/api/contracts';
import { inventoryRoutes } from '../server/api/inventory';
import { worldRoutes } from '../server/api/world';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { getWorldEvent } from '../server/game/world/events';
import { onContractKill } from '../server/game/economy/contracts';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

describe('v0.6-LAN3 world and economy', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(bankRoutes);
    await app.register(contractRoutes);
    await app.register(inventoryRoutes);
    await app.register(worldRoutes);
    createCharacter(app.db, {
      name: 'Экономист',
      startLocationId: 'zarya',
      items: gameData.items.items,
      newGame: true,
    });
    updateCharacter(app.db, { id: 1, money: 1000 });
    // Production characters receive the starter duffel from wake_up.
    addItem(app.db, 'duffel_bag', 1, 'backpack');
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  it('moves an item instance into the bank and back without losing condition', async () => {
    const row = addItem(app.db, 'ak74', 1, null, [], true);
    app.db
      .prepare('UPDATE inventory SET durability = 41, durability_max = 90 WHERE id = ?')
      .run(row.id);

    const deposit = await app.inject({
      method: 'POST',
      url: '/api/bank/deposit',
      payload: { inventoryId: row.id },
    });
    expect(deposit.statusCode).toBe(200);
    expect(getInventory(app.db).find((entry) => entry.id === row.id)).toBeUndefined();
    const bank = deposit.json().bank;
    expect(bank).toHaveLength(1);
    expect(bank[0]).toMatchObject({ itemId: 'ak74', qty: 1, durability: 41, durabilityMax: 90 });

    const withdraw = await app.inject({
      method: 'POST',
      url: '/api/bank/withdraw',
      payload: { bankId: bank[0].bankId },
    });
    expect(withdraw.statusCode).toBe(200);
    const restored = getInventory(app.db).find((entry) => entry.itemId === 'ak74')!;
    expect(restored.durability).toBe(41);
    expect(restored.durabilityMax).toBe(90);
  });

  it('rejects bank access outside a city', async () => {
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const res = await app.inject({ method: 'GET', url: '/api/bank' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_in_city');
  });

  it('runs a kill contract, pays rewards and starts its cooldown', async () => {
    const accept = await app.inject({
      method: 'POST',
      url: '/api/contracts/accept',
      payload: { contractId: 'zarya_rats' },
    });
    expect(accept.statusCode).toBe(200);
    expect(accept.json().contracts.find((c: { contractId: string }) => c.contractId === 'zarya_rats').status)
      .toBe('active');

    onContractKill(app.db, 'pipe_rat', 4, gameData.contracts!.contracts);
    const before = getCharacter(app.db)!.money;
    const claim = await app.inject({
      method: 'POST',
      url: '/api/contracts/claim',
      payload: { contractId: 'zarya_rats' },
    });
    expect(claim.statusCode).toBe(200);
    expect(getCharacter(app.db)!.money).toBe(before + 55);
    const entry = claim.json().contracts.find((c: { contractId: string }) => c.contractId === 'zarya_rats');
    expect(entry.status).toBe('cooldown');
    expect(entry.cooldownUntil).toBeTruthy();
  });

  it('grants caravan cargo, requires the destination and consumes it on claim', async () => {
    const accept = await app.inject({
      method: 'POST',
      url: '/api/contracts/accept',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    expect(accept.statusCode).toBe(200);
    expect(getInventory(app.db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(4);

    const early = await app.inject({
      method: 'POST',
      url: '/api/contracts/claim',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    expect(early.statusCode).toBe(400);
    expect(early.json().error).toBe('destination');

    updateCharacter(app.db, { id: 1, location_id: 'soviet_base' });
    const before = getCharacter(app.db)!.money;
    const claim = await app.inject({
      method: 'POST',
      url: '/api/contracts/claim',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    expect(claim.statusCode).toBe(200);
    expect(getCharacter(app.db)!.money).toBe(before + 120);
    expect(getInventory(app.db).find((entry) => entry.itemId === 'scrap_metal')).toBeUndefined();
  });

  it('refuses to abandon a caravan without returning the cargo', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/contracts/accept',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    // Simulate selling the loaned cargo: the contract cannot be closed until
    // the goods are back in the inventory.
    app.db
      .prepare('DELETE FROM inventory WHERE character_id = 1 AND item_id = ?')
      .run('scrap_metal');
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/contracts/abandon',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    expect(blocked.statusCode).toBe(400);
    expect(blocked.json().error).toBe('missing_cargo');
    const stillActive = await app.inject({ method: 'GET', url: '/api/contracts' });
    expect(
      stillActive.json().contracts.find(
        (c: { contractId: string }) => c.contractId === 'zarya_caravan_pepel',
      ).status,
    ).toBe('active');

    addItem(app.db, 'scrap_metal', 4);
    const closed = await app.inject({
      method: 'POST',
      url: '/api/contracts/abandon',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    expect(closed.statusCode).toBe(200);
  });

  it('allows only one active contract and blocks another accept', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/contracts/accept',
      payload: { contractId: 'zarya_caravan_pepel' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/contracts/accept',
      payload: { contractId: 'zarya_rats' },
    });
    expect(second.statusCode).toBe(400);
    expect(second.json().error).toBe('other_active');
  });

  it('exposes map markers for factions, events and city services', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/world' });
    expect(res.statusCode).toBe(200);
    const zarya = res.json().locations.find((loc: { id: string }) => loc.id === 'zarya');
    expect(zarya.controllingFaction).toBeNull();
    expect(zarya.freeCity).toBe(true);
    expect(zarya.faction).toBeNull();
    expect(zarya.event).toBeTruthy();
    expect(zarya.services).toMatchObject({
      shop: true,
      bank: true,
      contracts: true,
      workshop: true,
      arena: true,
    });
    expect(zarya.activeBattle).toBeNull();
    // v0.13: the map is open; every location exposes its display payload.
    expect(res.json().locations.every((loc: { isVisible: boolean }) => loc.isVisible)).toBe(true);
    const far = res.json().locations.find((loc: { id: string }) => loc.id === 'institute_9');
    expect(far.nameKey).toBeTruthy();
    expect(far.services).toBeTruthy();
  });

  it('rotates location events deterministically per window', () => {
    const zarya = gameData.world.locations.find((loc) => loc.id === 'zarya')!;
    const first = getWorldEvent(gameData.worldEvents, zarya, 1_000_000)!;
    const again = getWorldEvent(gameData.worldEvents, zarya, 1_000_000)!;
    expect(again.event.id).toBe(first.event.id);
    expect(first.windowStart).toBe(again.windowStart);
    expect(first.windowEnd).toBeGreaterThan(first.windowStart);
    const next = getWorldEvent(gameData.worldEvents, zarya, first.windowEnd + 1)!;
    expect(next.windowStart).toBe(first.windowEnd);
  });

  it('repair requires materials as well as money', async () => {
    const row = addItem(app.db, 'ak74', 1, null, [], true);
    app.db
      .prepare('UPDATE inventory SET durability = 0, durability_max = 90 WHERE id = ?')
      .run(row.id);
    const res = await app.inject({
      method: 'POST',
      url: '/api/inventory/repair',
      payload: { inventoryId: row.id },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('missing_resources');
    // v1.86: ak74 is a gate-16 weapon, so the band materials are demanded, and
    // the 90-point wear multiplies the base cost (×⌈90/30⌉ = 3).
    expect(res.json().missing).toMatchObject({
      steel_ingot: { need: 3 },
      heavy_alloy: { need: 3 },
    });
  });

  it('deletes mission, faction and actor child rows with the character', () => {
    app.db
      .prepare(
        `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
         VALUES (1, 'clear_ash_road', 0, 'active')`,
      )
      .run();
    app.db
      .prepare(
        `INSERT INTO character_missions (character_id, mission_id, completions)
         VALUES (1, 'clear_ash_road', 1)`,
      )
      .run();
    app.db
      .prepare('INSERT INTO character_reputation (character_id, faction_id, value) VALUES (1, ?, 10)')
      .run('soviet');
    app.db
      .prepare(
        'INSERT INTO character_faction_contracts (character_id, faction_id, progress) VALUES (1, ?, 1)',
      )
      .run('soviet');
    app.db
      .prepare(
        `INSERT INTO location_actors
           (character_id, location_id, name_key, faction_id, level, hp, hp_max)
         VALUES (1, 'zarya', 'actor.test', 'soviet', 1, 10, 10)`,
      )
      .run();

    expect(deleteCharacter(app.db, 1)).toBe(true);
    for (const table of [
      'mission_runs',
      'character_missions',
      'character_reputation',
      'character_faction_contracts',
      'location_actors',
    ]) {
      const row = app.db
        .prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE character_id = 1`)
        .get() as { c: number };
      expect(row.c, table).toBe(0);
    }
  });
});
