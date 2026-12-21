// v1.63: lot-only items show the real cheapest lot price, the buy API returns
// the actual charged total across mixed price tiers, and AI sellers ask
// different prices for the same item instead of repeating one number.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { insertLot, listLots } from '../server/db/shop-lot-repo';
import { getShop } from '../server/db/shop-repo';
import {
  buyItem,
  getShopBuyContext,
  getShopBuyPrice,
  prepareShopStock,
} from '../server/game/economy/shop';
import { ensureShopOffers } from '../server/game/economy/shop-offers';
import {
  AGENT_LOT_PRICE_MAX_MULT,
  AGENT_LOT_PRICE_MIN_MULT,
  agentLotPrice,
  ensureAgentTick,
} from '../server/game/world/agents';
import { shopRoutes } from '../server/api/shop';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import type { GameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

function makeDb(location = 'pepel'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Покупатель',
    startLocationId: location,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, location_id: location, money: 1000 });
  return db;
}

describe('v1.63 shop lot pricing', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb('pepel');
  });
  afterEach(() => db.close());

  it('shows the actual cheapest lot price when the shop has no NPC stock', async () => {
    const shop = getShop(gameData, 'pepel_shop')!;
    const bonePistol = gameData.items.items.find((item) => item.id === 'bone_pistol')!;
    // Pepel's 0.9 shop multiplier makes the theoretical NPC price 108.
    const theoretical = getShopBuyPrice(
      shop,
      bonePistol,
      undefined,
      getShopBuyContext(db, { ...gameData, worldEvents: undefined } as GameData, shop),
    );
    expect(theoretical).toBe(108);
    insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'Голодный Волк',
      qty: 1,
      price: 120,
    });

    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', { ...gameData, worldEvents: undefined } as GameData);
    await app.register(shopRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/shop/pepel_shop' });
    expect(res.statusCode).toBe(200);
    const entry = res
      .json()
      .shop.items.find((item: { itemId: string }) => item.itemId === 'bone_pistol');
    expect(entry.price).toBe(120);
    expect(entry.source).toBe('player');
    expect(entry.sellerName).toBe('Голодный Волк');
    expect(entry.priceTiers).toEqual([{ price: 120, qty: 1 }]);
    await app.close();
  });

  it('totals mixed lot tiers and returns the charged amount from buy', async () => {
    const shop = getShop(gameData, 'pepel_shop')!;
    insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'A',
      qty: 1,
      price: 108,
    });
    insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'B',
      qty: 1,
      price: 120,
    });
    const result = buyItem(db, gameData, shop.id, 'bone_pistol', 2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.total).toBe(228);
    expect(result.character.money).toBe(772);
    expect(listLots(db, shop.id, 'bone_pistol')).toHaveLength(0);

    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', { ...gameData, worldEvents: undefined } as GameData);
    await app.register(shopRoutes);
    prepareShopStock(db, app.gameData, shop);
    ensureShopOffers(db, app.gameData, shop);
    insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'C',
      qty: 1,
      price: 111,
    });
    updateCharacter(db, { id: 1, money: 1000 });
    const res = await app.inject({
      method: 'POST',
      url: '/api/shop/pepel_shop/buy',
      payload: { itemId: 'bone_pistol', qty: 1 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(111);
    await app.close();
  });

  it('varies AI lot prices within the markup band and reprices legacy bot lots', () => {
    const base = 120;
    const prices = new Set(
      [1, 2, 3, 4, 5].map((id) => agentLotPrice(base, `${id}:bone_pistol:0`)),
    );
    expect(prices.size).toBeGreaterThan(1);
    for (const price of prices) {
      expect(price).toBeGreaterThanOrEqual(
        Math.round(base * AGENT_LOT_PRICE_MIN_MULT),
      );
      expect(price).toBeLessThanOrEqual(
        Math.round(base * AGENT_LOT_PRICE_MAX_MULT),
      );
    }

    const shop = getShop(gameData, 'pepel_shop')!;
    const firstId = insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'Старый Волк',
      qty: 1,
      price: 120,
    });
    const secondId = insertLot(db, {
      shopId: shop.id,
      itemId: 'bone_pistol',
      sellerId: -1,
      sellerName: 'Сухой Ветер',
      qty: 1,
      price: 120,
    });
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const repriced = listLots(db, shop.id, 'bone_pistol').filter(
      (lot) => lot.id === firstId || lot.id === secondId,
    );
    expect(repriced).toHaveLength(2);
    expect(repriced[0]!.price).not.toBe(120);
    expect(repriced[1]!.price).not.toBe(120);
    expect(repriced[0]!.price).not.toBe(repriced[1]!.price);
  });
});
