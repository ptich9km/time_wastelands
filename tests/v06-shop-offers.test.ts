// v1.51 trade basis: NPC shops sell basic resources only, quantity scales with
// city prosperity, and crafted gear reaches the shelf as persistent lots from
// players and AI producers/miners.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getShop, getShopState } from '../server/db/shop-repo';
import { insertLot, listLots } from '../server/db/shop-lot-repo';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { setReputation } from '../server/db/faction-repo';
import { prepareShopStock, buyItem } from '../server/game/economy/shop';
import { ensureShopOffers, isVisibleBaseItem } from '../server/game/economy/shop-offers';
import { ensureCityState } from '../server/game/world/city-prosperity';
import { pruneAgentMarket } from '../server/game/world/agents';
import { shopRoutes } from '../server/api/shop';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const SHOP = getShop(gameData, 'soviet_base_shop')!;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  const character = createCharacter(db, {
    name: 'Торговец',
    startLocationId: 'soviet_base',
    items: gameData.items.items,
  });
  const pipe = addItem(db, 'rusty_pipe', 1, null, [], true);
  equipItem(db, character, pipe.id, gameData);
  updateCharacter(db, {
    id: 1,
    level: 22,
    location_id: 'soviet_base',
    money: 20000,
    str: 50,
    agi: 50,
    int: 50,
    end: 50,
    per: 50,
    intel: 50,
  });
  setReputation(db, 'soviet', 40);
  return db;
}

describe('v1.51 resource shops and lots', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('does not generate NPC gear offers and keeps the shelf resource-only', () => {
    const now = new Date();
    expect(ensureShopOffers(db, gameData, SHOP, now, () => 0)).toEqual([]);
    const states = prepareShopStock(db, gameData, SHOP, now.getTime());
    expect(states.length).toBe(SHOP.stock.length);
    for (const state of states) {
      const item = gameData.items.items.find((entry) => entry.id === state.itemId)!;
      expect(isVisibleBaseItem(gameData, SHOP, item), state.itemId).toBe(true);
      expect(state.stock).toBeGreaterThan(0);
    }
    const gear = gameData.items.items.find((item) => item.id === 'an94')!;
    expect(isVisibleBaseItem(gameData, SHOP, gear)).toBe(false);
  });

  it('scales NPC resource quantities with city prosperity', () => {
    const now = Date.now();
    ensureCityState(db, gameData, 'soviet_base', now);
    db.prepare('UPDATE city_prosperity SET prosperity = 20 WHERE location_id = ?').run(
      'soviet_base',
    );
    prepareShopStock(db, gameData, SHOP, now);
    const low = getShopState(db, SHOP.id).find((row) => row.itemId === 'scrap_metal')!.stock;

    const later = now + 16 * 60 * 1000;
    ensureCityState(db, gameData, 'soviet_base', later);
    db.prepare('UPDATE city_prosperity SET prosperity = 90 WHERE location_id = ?').run(
      'soviet_base',
    );
    prepareShopStock(db, gameData, SHOP, later);
    const high = getShopState(db, SHOP.id).find((row) => row.itemId === 'scrap_metal')!.stock;
    expect(high).toBeGreaterThan(low);
  });

  it('sells crafted gear only through a lot and keeps lots until bought', () => {
    const now = Date.now();
    prepareShopStock(db, gameData, SHOP, now);
    expect(buyItem(db, gameData, SHOP.id, 'an94')).toEqual({
      ok: false,
      error: 'out_of_stock',
    });
    insertLot(db, {
      shopId: SHOP.id,
      itemId: 'an94',
      sellerId: 1,
      sellerName: 'Сталкер',
      qty: 1,
      price: 5000,
    });
    // Lots are never swept by the old market TTL.
    pruneAgentMarket(db, now + 24 * 60 * 60 * 1000);
    expect(listLots(db, SHOP.id, 'an94')).toHaveLength(1);
    const bought = buyItem(db, gameData, SHOP.id, 'an94');
    expect(bought.ok).toBe(true);
    expect(listLots(db, SHOP.id, 'an94')).toHaveLength(0);
    expect(getInventory(db).some((row) => row.itemId === 'an94')).toBe(true);
  });

  it('exposes resources and lot-only gear through the shop API', async () => {
    insertLot(db, {
      shopId: SHOP.id,
      itemId: 'an94',
      sellerId: 1,
      sellerName: 'Сталкер',
      qty: 1,
      price: 5000,
    });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/shop/soviet_base_shop' });
    expect(res.statusCode).toBe(200);
    const items = res.json().shop.items as Array<{ itemId: string; vendorStock?: number }>;
    const ids = new Set(items.map((entry) => entry.itemId));
    expect(ids.has('scrap_metal')).toBe(true);
    expect(ids.has('an94')).toBe(true);
    const lot = items.find((entry) => entry.itemId === 'an94') as unknown as { source: string; stock: number };
    expect(lot.source).toBe('player');
    expect(lot.stock).toBe(1);
    const bought = await app.inject({
      method: 'POST',
      url: '/api/shop/soviet_base_shop/buy',
      payload: { itemId: 'an94' },
    });
    expect(bought.statusCode).toBe(200);
    await app.close();
  });

  it('rejects buying non-resource NPC stock even if an old state row claims stock', () => {
    const now = Date.now();
    prepareShopStock(db, gameData, SHOP, now);
    // An old save may still carry a gear row; there is no lot and no shelf.
    db.prepare(
      `INSERT OR REPLACE INTO shop_state
         (shop_id, item_id, stock, player_stock, inflation, trend, restocked_at)
       VALUES (?, 'an94', 3, 0, 0, 0, ?)`,
    ).run(SHOP.id, new Date(now).toISOString());
    expect(buyItem(db, gameData, SHOP.id, 'an94')).toEqual({
      ok: false,
      error: 'out_of_stock',
    });
  });
});
