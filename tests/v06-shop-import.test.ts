// v0.6 economy: a city import activity restocks and discounts the local shop.
// The event is materialized once per restock window, not on every request.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getShop, getShopState, restockIfNeeded, RESTOCK_MS } from '../server/db/shop-repo';
import {
  ensureImportStock,
  getShopBuyContext,
  getShopBuyPrice,
  getShopImportInfo,
  prepareShopStock,
} from '../server/game/economy/shop';
import { createActivityFromTemplate } from '../server/game/world/activities';
import { shopRoutes } from '../server/api/shop';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const SHOP = getShop(gameData, 'zarya_shop')!;
const ZARYA = gameData.world.locations.find((entry) => entry.id === 'zarya')!;
const TEMPLATE = gameData.activities!.templates.find((t) => t.id === 'server_import')!;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Торговец',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, money: 1000, location_id: 'zarya' });
  return db;
}

function stateOf(db: Database.Database, itemId: string) {
  return getShopState(db, SHOP.id).find((entry) => entry.itemId === itemId)!;
}

describe('shop import event', () => {
  let db: Database.Database;
  const now = 1_800_000_000_000;

  beforeEach(() => {
    db = makeDb();
    restockIfNeeded(db, SHOP, now, () => 0);
  });
  afterEach(() => db.close());

  it('adds a one-time stock bonus and a price discount', () => {
    const metalBefore = stateOf(db, 'scrap_metal');
    const item = gameData.items.items.find((entry) => entry.id === 'scrap_metal')!;
    const priceBefore = getShopBuyPrice(
      SHOP,
      item,
      metalBefore,
      getShopBuyContext(db, gameData, SHOP),
    );

    const activity = createActivityFromTemplate(db, TEMPLATE, ZARYA, now);

    expect(getShopImportInfo(db, gameData, SHOP, now)).toMatchObject({
      activityId: activity.id,
      discountPercent: 10,
      stockBonus: 2,
    });

    const states = ensureImportStock(db, gameData, SHOP, now);
    expect(states.find((entry) => entry.itemId === 'scrap_metal')!.stock).toBe(
      metalBefore.stock + 2,
    );
    const priceAfter = getShopBuyPrice(
      SHOP,
      item,
      states.find((entry) => entry.itemId === 'scrap_metal'),
      getShopBuyContext(db, gameData, SHOP),
    );
    expect(priceAfter).toBeLessThan(priceBefore);

    // A second read in the same restock window must not add stock again.
    const again = ensureImportStock(db, gameData, SHOP, now);
    expect(again.find((entry) => entry.itemId === 'scrap_metal')!.stock).toBe(
      metalBefore.stock + 2,
    );
  });

  it('applies the bonus once per restock window and again after the next restock', () => {
    createActivityFromTemplate(db, TEMPLATE, ZARYA, now);
    const base = SHOP.stock.find((entry) => entry.itemId === 'scrap_metal')!.baseQty;

    const first = prepareShopStock(db, gameData, SHOP, now);
    const firstStock = first.find((entry) => entry.itemId === 'scrap_metal')!.stock;
    expect(firstStock).toBeGreaterThan(base);

    // Same window: another read must not add the bonus again.
    const same = prepareShopStock(db, gameData, SHOP, now + 1000);
    expect(same.find((entry) => entry.itemId === 'scrap_metal')!.stock).toBe(firstStock);

    const next = prepareShopStock(db, gameData, SHOP, now + RESTOCK_MS + 1000);
    expect(next.find((entry) => entry.itemId === 'scrap_metal')!.stock).toBeGreaterThanOrEqual(base + 2);
  });
});

describe('GET /api/shop/:id exposes the import event', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);
  });
  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('includes importEvent and the restocked catalog', async () => {
    createActivityFromTemplate(db, TEMPLATE, ZARYA);

    const res = await app.inject({ method: 'GET', url: '/api/shop/zarya_shop' });
    expect(res.statusCode).toBe(200);
    const body = res.json().shop;
    expect(body.importEvent).toMatchObject({
      discountPercent: 10,
      stockBonus: 2,
    });
    const metal = body.items.find((entry: { itemId: string }) => entry.itemId === 'scrap_metal');
    expect(metal.stock).toBeGreaterThan(
      SHOP.stock.find((entry) => entry.itemId === 'scrap_metal')!.baseQty,
    );
  });
});
