// v0.6 economy depth: military ranks discount city purchases, and selling loot
// feeds the local shop instead of being a one-way conversion into tags.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import {
  getSellPrice,
  getShop,
  getShopState,
  restockIfNeeded,
} from '../server/db/shop-repo';
import { listLots } from '../server/db/shop-lot-repo';
import {
  getShopBuyContext,
  getShopBuyPrice,
  sellItem,
} from '../server/game/economy/shop';
import { shopRoutes } from '../server/api/shop';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const SHOP = getShop(gameData, 'zarya_shop')!;
const MEDKIT = gameData.items.items.find((item) => item.id === 'rare_crystal')!;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Снабженец',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, money: 1000, location_id: 'zarya' });
  restockIfNeeded(db, SHOP);
  return db;
}

describe('v0.6 shop supply and rank discount', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('applies a 2%-per-rank military discount to the shared buy context', () => {
    const state = getShopState(db, SHOP.id).find((entry) => entry.itemId === 'rare_crystal')!;
    const base = getShopBuyPrice(
      SHOP,
      MEDKIT,
      state,
      getShopBuyContext(db, gameData, SHOP),
    );

    db.prepare(
      `INSERT INTO character_missions
         (character_id, mission_id, completions, first_completed_at, last_completed_at)
       VALUES (1, 'clear_warehouse', 6, ?, ?)`,
    ).run(new Date().toISOString(), new Date().toISOString());

    const context = getShopBuyContext(db, gameData, SHOP);
    expect(context.militaryRank).toBe(3);
    expect(context.rankMult).toBeCloseTo(0.94, 10);
    const discounted = getShopBuyPrice(SHOP, MEDKIT, state, context);
    expect(discounted).toBeLessThan(base);
  });

  it('selling creates a priced lot and cools purchase inflation', () => {
    db.prepare(
      `UPDATE shop_state SET inflation = 5 WHERE shop_id = ? AND item_id = 'rare_crystal'`,
    ).run(SHOP.id);
    const before = listLots(db, SHOP.id, 'rare_crystal').length;
    const row = addItem(db, 'rare_crystal', 1);
    const result = sellItem(db, gameData, SHOP.id, row.id);
    expect(result.ok).toBe(true);

    // v0.34: the shop keeps the goods as a lot with its own price.
    const lots = listLots(db, SHOP.id, 'rare_crystal');
    expect(lots.length).toBe(before + 1);
    expect(lots[lots.length - 1]?.sellerId).toBe(1);
    const after = getShopState(db, SHOP.id).find((entry) => entry.itemId === 'rare_crystal')!;
    expect(after.inflation).toBe(4.5);
  });

  it('exposes the rank discount and exact sell quotes to the client', async () => {
    db.prepare(
      `INSERT INTO character_missions
         (character_id, mission_id, completions, first_completed_at, last_completed_at)
       VALUES (1, 'clear_warehouse', 3, ?, ?)`,
    ).run(new Date().toISOString(), new Date().toISOString());
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);

    const res = await app.inject({ method: 'GET', url: '/api/shop/zarya_shop' });
    expect(res.statusCode).toBe(200);
    const shop = res.json().shop;
    expect(shop.military).toEqual({
      rank: 2,
      nameKey: 'military.rank.corporal',
      discountPercent: 4,
    });
    expect(shop.sell.baseMultiplier).toBeGreaterThan(0);
    expect(shop.sell.rates.scrap_metal).toBeGreaterThan(0);
    expect(shop.items.find((item: { itemId: string }) => item.itemId === 'rare_crystal'))
      .toHaveProperty('inflation');
    await app.close();
  });

  it('pays less for dumping goods into a saturated shop', () => {
    expect(getSellPrice(100, false, 0, 10)).toBeGreaterThan(
      getSellPrice(100, false, 20, 10),
    );
    // The base acceptance case is unchanged when stock data is absent.
    expect(getSellPrice(15, false)).toBe(7);
  });
});
