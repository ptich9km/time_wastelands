// v0.5: city repair and per-instance weapon upgrades.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { updateCharacter } from '../server/db/character-repo';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

describe('v0.5 repair and upgrade API', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(characterRoutes);
    await app.register(inventoryRoutes);
    await app.listen({ port: 0 });
    const addr = app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    createCharacter(app.db, {
      name: 'Мастер',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    updateCharacter(app.db, { id: 1, money: 5000 });
    addItem(app.db, 'scrap_metal', 20);
    addItem(app.db, 'polymer', 20);
    // v1.86: service materials follow the item's gate; ak74 is a gate-16 weapon.
    addItem(app.db, 'steel_ingot', 30);
    addItem(app.db, 'heavy_alloy', 30);
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  const post = (url: string, payload: unknown) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

  it('repairs a worn weapon and permanently lowers its max durability', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    app.db
      .prepare('UPDATE inventory SET durability = 0, durability_max = 90 WHERE id = ?')
      .run(row.id);
    const before = getCharacter(app.db)!.money;
    const res = await post('/api/inventory/repair', { inventoryId: row.id });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      inventory: Array<{ inventoryId: number; condition: { current: number; max: number } }>;
      character: { money: number };
    };
    const repaired = data.inventory.find((i) => i.inventoryId === row.id)!;
    expect(repaired.condition.max).toBeLessThan(90);
    expect(repaired.condition.current).toBe(repaired.condition.max);
    expect(data.character.money).toBeLessThan(before);
  });

  // v1.78: soulbinding is a transfer lock, never a maintenance lock. The gear a
  // character is actually wearing is always the most worn, so repairing it must
  // work without taking it off first.
  it('repairs a worn soulbound weapon while it is still equipped', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    app.db
      .prepare(
        "UPDATE inventory SET durability = 10, durability_max = 90, bound_to = 'Мастер' WHERE id = ?",
      )
      .run(row.id);
    const before = getCharacter(app.db)!.money;
    const res = await post('/api/inventory/repair', { inventoryId: row.id });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      inventory: Array<{
        inventoryId: number;
        equippedSlot: string | null;
        boundTo: string | null;
        condition: { current: number; max: number };
      }>;
      character: { money: number };
    };
    const repaired = data.inventory.find((i) => i.inventoryId === row.id)!;
    expect(repaired.equippedSlot).toBe('weapon');
    expect(repaired.boundTo).toBe('Мастер');
    expect(repaired.condition.current).toBe(repaired.condition.max);
    expect(repaired.condition.max).toBeLessThan(90);
    expect(data.character.money).toBeLessThan(before);
  });

  it('exposes upgrade prices, levels and effects with the inventory', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    const res = await fetch(`${baseUrl}/api/inventory`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      items: Array<{
        inventoryId: number;
        upgradeOptions: Array<{
          stat: string;
          level: number;
          maxLevel: number;
          price: number;
          perLevel: number;
          unit: string;
        }>;
      }>;
    };
    const weapon = data.items.find((i) => i.inventoryId === row.id)!;
    expect(weapon.upgradeOptions).toHaveLength(3);
    expect(weapon.upgradeOptions[0]).toMatchObject({
      stat: 'accuracy',
      level: 0,
      maxLevel: 3,
      perLevel: 2,
      unit: 'percent',
    });
    expect(weapon.upgradeOptions[0].price).toBeGreaterThan(0);
    expect(weapon.upgradeOptions.find((o) => o.stat === 'range')?.maxLevel).toBe(3);
  });

  // v1.87: the item card shows the repair materials as icons with have/need, so
  // every priced row must carry what the backpack actually holds.
  it('prices repair materials per instance with the amount on hand', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    app.db
      .prepare('UPDATE inventory SET durability = 30, durability_max = 90 WHERE id = ?')
      .run(row.id);
    addItem(app.db, 'steel_ingot', 5);

    const res = await fetch(`${baseUrl}/api/inventory`);
    const data = (await res.json()) as {
      items: Array<{
        inventoryId: number;
        repairResources?: { itemId: string; qty: number; have: number }[];
      }>;
      workshop: { repairResources: { itemId: string; qty: number; have: number }[] };
    };
    const weapon = data.items.find((i) => i.inventoryId === row.id)!;
    expect(weapon.repairResources?.length).toBeGreaterThan(0);
    const onHand = (itemId: string) =>
      getInventory(app.db)
        .filter((entry) => entry.itemId === itemId)
        .reduce((sum, entry) => sum + entry.qty, 0);
    // ak74 is gate 16 with 60 wear points at divisor 30: two sets of the band.
    expect(weapon.repairResources).toEqual(
      expect.arrayContaining([
        {
          itemId: 'steel_ingot',
          qty: 2,
          have: onHand('steel_ingot'),
          item: expect.objectContaining({ id: 'steel_ingot' }),
        },
        {
          itemId: 'heavy_alloy',
          qty: 2,
          have: onHand('heavy_alloy'),
          item: expect.objectContaining({ id: 'heavy_alloy' }),
        },
      ]),
    );
    // The fallback list carries the same shape for legacy rows.
    expect(data.workshop.repairResources.every((cost) => typeof cost.have === 'number')).toBe(
      true,
    );
  });

  it('upgrades accuracy and magazine on a firearm', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    const acc = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'accuracy',
    });
    expect(acc.status).toBe(200);
    const mag = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'magazine',
    });
    expect(mag.status).toBe(200);
    const item = getInventory(app.db).find((i) => i.id === row.id)!;
    expect(item.upgradeAccuracy).toBe(1);
    expect(item.upgradeMagazine).toBe(1);
  });

  it('reports missing upgrade materials instead of a generic client error', async () => {
    app.db
      .prepare(
        "DELETE FROM inventory WHERE item_id IN ('scrap_metal', 'polymer', 'steel_ingot', 'heavy_alloy')",
      )
      .run();
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    const before = await fetch(`${baseUrl}/api/inventory`);
    const beforeData = (await before.json()) as {
      items: Array<{
        inventoryId: number;
        upgradeOptions: Array<{
          canUpgrade: boolean;
          resources: Array<{ itemId: string; need: number; have: number }>;
        }>;
      }>;
    };
    const option = beforeData.items.find((i) => i.inventoryId === row.id)!.upgradeOptions[0]!;
    expect(option.canUpgrade).toBe(false);
    // v1.86: a gate-16 weapon upgrades with the band materials, not scrap.
    expect(option.resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ itemId: 'heavy_alloy', need: 1, have: 0 }),
        expect.objectContaining({ itemId: 'polymer', need: 2, have: 0 }),
      ]),
    );
    const rejected = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'accuracy',
    });
    expect(rejected.status).toBe(400);
    const rejectedData = (await rejected.json()) as {
      error: string;
      missing: Record<string, { need: number; have: number }>;
    };
    expect(rejectedData.error).toBe('missing_resources');
    expect(rejectedData.missing.heavy_alloy).toEqual({ need: 1, have: 0 });

    addItem(app.db, 'heavy_alloy', 1);
    addItem(app.db, 'polymer', 2);
    const accepted = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'accuracy',
    });
    expect(accepted.status).toBe(200);
  });

  it('rejects repairs outside a city', async () => {
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const row = addItem(app.db, 'ak74', 1, 'weapon', [], true);
    app.db.prepare('UPDATE inventory SET durability = 0, durability_max = 90 WHERE id = ?').run(row.id);
    updateCharacter(app.db, { id: 1, location_id: 'ash_road' });
    const res = await post('/api/inventory/repair', { inventoryId: row.id });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('not_in_city');
  });
});
