// v0.78: melee weapons are upgraded with sharpening/spikes (damage), not
// accuracy. The old accuracy levels on melee rows migrate to damage on boot.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { updateCharacter } from '../server/db/character-repo';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { effectiveWeapon } from '../server/game/items/condition';
import { migrateLegacyMeleeUpgrades } from '../server/game/items/migrate-upgrades';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const knife = gameData.items.items.find(
  (item) => item.id === 'katana',
);
if (!knife || knife.type !== 'weapon') throw new Error('katana missing');

describe('v0.78 melee damage upgrade API', () => {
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
      name: 'Мясник',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    updateCharacter(app.db, { id: 1, money: 5000 });
    addItem(app.db, 'scrap_metal', 20);
    addItem(app.db, 'polymer', 20);
    // v1.86: upgrade materials depend on the item gate (this blade is gate 15+).
    addItem(app.db, 'steel_ingot', 30);
    addItem(app.db, 'heavy_alloy', 30);
    app.db
      .prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'")
      .run();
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

  it('offers only a damage upgrade for melee and raises effective damage', async () => {
    const row = addItem(app.db, 'katana', 1, 'weapon', [], true);
    const beforeRes = await fetch(`${baseUrl}/api/inventory`);
    const beforeData = (await beforeRes.json()) as {
      items: Array<{
        inventoryId: number;
        item: { damage: { min: number; max: number } };
        upgradeOptions: Array<{
          stat: string;
          level: number;
          maxLevel: number;
          perLevel: number;
          unit: string;
        }>;
      }>;
    };
    const before = beforeData.items.find((i) => i.inventoryId === row.id)!;
    expect(before.upgradeOptions).toHaveLength(1);
    expect(before.upgradeOptions[0]).toMatchObject({
      stat: 'damage',
      level: 0,
      maxLevel: 3,
      perLevel: 10,
      unit: 'percent',
    });
    expect(before.upgradeOptions.some((o) => o.stat === 'accuracy')).toBe(false);

    const res = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'damage',
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const item = getInventory(app.db).find((i) => i.id === row.id)!;
    expect(item.upgradeDamage).toBe(1);

    const afterRes = await fetch(`${baseUrl}/api/inventory`);
    const afterData = (await afterRes.json()) as {
      items: Array<{ inventoryId: number; item: { damage: { min: number; max: number } } }>;
    };
    const after = afterData.items.find((i) => i.inventoryId === row.id)!;
    const cfg = gameData.battleConfig.itemCondition;
    const baseEffective = effectiveWeapon(
      knife!,
      { current: 100, max: 100, base: 100, accuracy: 0, magazine: 0, range: 0, damage: 0 },
      cfg,
    );
    expect(after.item.damage.min).toBeGreaterThan(baseEffective.damage.min);
    expect(after.item.damage.max).toBeGreaterThan(baseEffective.damage.max);
  });

  it('rejects accuracy on melee and damage on firearms', async () => {
    const melee = addItem(app.db, 'katana', 1, 'weapon', [], true);
    const acc = await post('/api/inventory/upgrade', {
      inventoryId: melee.id,
      stat: 'accuracy',
    });
    expect(acc.status).toBe(400);
    expect(((await acc.json()) as { error: string }).error).toBe('not_upgradable');

    const gun = addItem(app.db, 'ak74', 1, null, [], true);
    const dmg = await post('/api/inventory/upgrade', {
      inventoryId: gun.id,
      stat: 'damage',
    });
    expect(dmg.status).toBe(400);
    expect(((await dmg.json()) as { error: string }).error).toBe('not_upgradable');
  });

  it('migrates legacy melee accuracy levels to damage in inventory and bank', () => {
    const db = openDb(':memory:');
    createCharacter(db, {
      name: 'Старый',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    const knifeRow = addItem(db, 'katana', 1, 'weapon', [], true);
    const gunRow = addItem(db, 'ak74', 1, null, [], true);
    db.prepare('UPDATE inventory SET upgrade_accuracy = 2 WHERE id = ?').run(knifeRow.id);
    db.prepare('UPDATE inventory SET upgrade_accuracy = 1 WHERE id = ?').run(gunRow.id);
    db.prepare(
      `INSERT INTO bank_items (character_id, item_id, qty, upgrade_accuracy)
       VALUES (1, 'katana', 1, 3)`,
    ).run();

    expect(migrateLegacyMeleeUpgrades(db, gameData.items.items)).toBe(2);
    const savedKnife = getInventory(db).find((i) => i.id === knifeRow.id)!;
    expect(savedKnife.upgradeDamage).toBe(2);
    expect(savedKnife.upgradeAccuracy).toBe(0);
    const savedGun = getInventory(db).find((i) => i.id === gunRow.id)!;
    expect(savedGun.upgradeAccuracy).toBe(1);
    expect(savedGun.upgradeDamage).toBe(0);
    const bank = db
      .prepare("SELECT upgrade_accuracy, upgrade_damage FROM bank_items WHERE item_id = 'katana'")
      .get() as { upgrade_accuracy: number; upgrade_damage: number };
    expect(bank).toEqual({ upgrade_accuracy: 0, upgrade_damage: 3 });
    db.close();
  });
});
