// v0.21: bank transfers must merge ordinary stacks in both directions.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import {
  depositInventoryItem,
  getBank,
  withdrawBankItem,
} from '../server/db/bank-repo';
import { bankRoutes } from '../server/api/bank';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

describe('v0.21 bank stacking', () => {
  let db: ReturnType<typeof openDb>;
  let app: FastifyInstance | null = null;

  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Кладовщик',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
  });

  afterEach(async () => {
    await app?.close();
    app = null;
    db.close();
  });

  it('merges a withdrawn stack into the existing inventory row', () => {
    const row = addItem(db, 'scrap_metal', 5);
    const deposited = depositInventoryItem(db, row.id, 2, 0, true);
    expect(deposited.ok).toBe(true);
    expect(getInventory(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(3);
    expect(getBank(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(2);

    const bankId = deposited.ok ? deposited.bankId : 0;
    expect(withdrawBankItem(db, bankId, 1, 0, true).ok).toBe(true);
    const inventoryRows = getInventory(db).filter(
      (entry) => entry.itemId === 'scrap_metal',
    );
    expect(inventoryRows).toHaveLength(1);
    expect(inventoryRows[0].qty).toBe(4);
    expect(getBank(db).find((entry) => entry.itemId === 'scrap_metal')?.qty).toBe(1);
  });

  it('deposits into an existing bank stack instead of duplicating it', () => {
    const row = addItem(db, 'wood', 5);
    depositInventoryItem(db, row.id, 2, 0, true);
    depositInventoryItem(db, row.id, 2, 0, true);
    const bankRows = getBank(db).filter((entry) => entry.itemId === 'wood');
    expect(bankRows).toHaveLength(1);
    expect(bankRows[0].qty).toBe(4);
    expect(getInventory(db).find((entry) => entry.itemId === 'wood')?.qty).toBe(1);
  });

  it('combines loose ammo rounds when merging packs', () => {
    const row = addItem(db, 'ammo_light', 2);
    db.prepare('UPDATE inventory SET rounds = 7 WHERE id = ?').run(row.id);
    const deposited = depositInventoryItem(db, row.id, 1, 10, true);
    expect(deposited.ok).toBe(true);
    const bankId = deposited.ok ? deposited.bankId : 0;
    const bank = getBank(db).find((entry) => entry.id === bankId)!;
    expect(bank.qty).toBe(1);
    expect(bank.rounds).toBe(0);

    expect(withdrawBankItem(db, bankId, 1, 10, true).ok).toBe(true);
    const inventory = getInventory(db).filter((entry) => entry.itemId === 'ammo_light');
    expect(inventory).toHaveLength(1);
    expect(inventory[0].qty).toBe(2);
    expect(inventory[0].rounds).toBe(7);
  });

  it('merges through the bank API as well', async () => {
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(bankRoutes);

    const row = addItem(db, 'scrap_metal', 5);
    const deposit = await app.inject({
      method: 'POST',
      url: '/api/bank/deposit',
      payload: { inventoryId: row.id, qty: 2 },
    });
    expect(deposit.statusCode).toBe(200);
    const bankId = deposit.json().bank[0].bankId as number;
    const withdraw = await app.inject({
      method: 'POST',
      url: '/api/bank/withdraw',
      payload: { bankId, qty: 1 },
    });
    expect(withdraw.statusCode).toBe(200);
    const inventoryRows = getInventory(db).filter(
      (entry) => entry.itemId === 'scrap_metal',
    );
    expect(inventoryRows).toHaveLength(1);
    expect(inventoryRows[0].qty).toBe(4);
  });

  it('keeps weapons as separate instances', () => {
    db.prepare('UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot IS NOT NULL').run();
    addItem(db, 'army_pistol', 1, null, [], true);
    const second = addItem(db, 'army_pistol', 1, null, [], true);
    const deposited = depositInventoryItem(db, second.id, 1, 0, false);
    expect(deposited.ok).toBe(true);
    const bankId = deposited.ok ? deposited.bankId : 0;
    expect(withdrawBankItem(db, bankId, 1, 0, false).ok).toBe(true);
    expect(
      getInventory(db).filter((entry) => entry.itemId === 'army_pistol'),
    ).toHaveLength(2);
  });
});
