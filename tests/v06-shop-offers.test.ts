// v0.6 economy: level 15+ gear is event stock; 7-14 rotates in high-level shops.
// Offers expire into caravans; winning the caravan pays the item exactly once.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getShop, getShopState, RESTOCK_MS } from '../server/db/shop-repo';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { addReputation } from '../server/db/faction-repo';
import { getCharacter } from '../server/game/entities/character';
import { startBattle } from '../server/game/battle/service';
import { syncAfterBattle } from '../server/game/battle/sync';
import { runWithCharacter } from '../server/db/context';
import { buyItem, prepareShopStock } from '../server/game/economy/shop';
import {
  ensureShopOffers,
  isEventOnlyItem,
  isVisibleBaseItem,
  listCaravans,
} from '../server/game/economy/shop-offers';
import { claimCaravan } from '../server/game/economy/caravans';
import { shopRoutes } from '../server/api/shop';
import { getCaravan } from '../server/db/shop-offer-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const SHOP = getShop(gameData, 'soviet_base_shop')!;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  const character = createCharacter(db, {
    name: 'Караванщик',
    startLocationId: 'soviet_base',
    items: gameData.items.items,
  });
  const pipe = addItem(db, 'rusty_pipe', 1, null, [], true);
  equipItem(db, character, pipe.id, gameData);
  updateCharacter(db, {
    id: 1,
    level: 10,
    location_id: 'soviet_base',
    money: 20000,
    str: 20,
    agi: 20,
    int: 20,
    end: 20,
    per: 20,
    intel: 20,
  });
  addReputation(db, 'soviet', 100);
  return db;
}

describe('v0.6 event shop offers and caravans', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('generates one tier 7-8 offer for a shop on the master tick', () => {
    const now = new Date();
    const offers = ensureShopOffers(db, gameData, SHOP, now, () => 0);
    expect(offers).toHaveLength(1);
    const item = gameData.items.items.find((entry) => entry.id === offers[0].itemId)!;
    expect(isEventOnlyItem(item)).toBe(true);
    expect(item.type === 'weapon' || item.type === 'armor').toBe(true);
    if (item.type === 'weapon' || item.type === 'armor') {
      // v0.28: equipment levels are tiers 1-8; 7-8 are event stock.
      expect(item.level).toBeGreaterThanOrEqual(7);
    }
    expect(new Date(offers[0].expiresAt).getTime()).toBeGreaterThan(now.getTime());
  });

  it('rotates a limited level 3-6 assortment instead of shelving every model', () => {
    const now = Date.now();
    const states = prepareShopStock(db, gameData, SHOP, now);
    const selected = states.filter((state) => state.stock > 0);
    const level = (id: string) => {
      const item = gameData.items.items.find((entry) => entry.id === id);
      return item && (item.type === 'weapon' || item.type === 'armor') ? item.level : 0;
    };
    const threeToFive = selected.filter((state) => {
      const lvl = level(state.itemId);
      return lvl >= 3 && lvl <= 5;
    });
    const six = selected.filter((state) => level(state.itemId) === 6);
    const eventOnly = states.filter((state) => level(state.itemId) >= 15);
    const baseline = states.filter((state) => level(state.itemId) <= 2);

    expect(threeToFive.length).toBeGreaterThan(2);
    expect(threeToFive.length).toBeLessThan(
      states.filter((state) => level(state.itemId) >= 3 && level(state.itemId) <= 5).length,
    );
    expect(six).toHaveLength(2);
    expect(eventOnly.every((state) => state.stock === 0)).toBe(true);
    expect(baseline.every((state) => state.stock > 0)).toBe(true);

    const next = prepareShopStock(db, gameData, SHOP, now + RESTOCK_MS + 1000);
    const nextSelected = new Set(
      next.filter((state) => state.stock > 0).map((state) => state.itemId),
    );
    const currentSelected = new Set(selected.map((state) => state.itemId));
    expect([...nextSelected].some((id) => !currentSelected.has(id))).toBe(true);
  });

  it('keeps hidden faction models out of the base counter', () => {
    const now = Date.now();
    const states = prepareShopStock(db, gameData, SHOP, now);
    const row = states.find((state) => {
      const item = gameData.items.items.find((entry) => entry.id === state.itemId);
      return (
        state.stock > 0 &&
        item?.type === 'weapon' &&
        item.tags.some((tag) => tag.startsWith('faction:')) &&
        item.id !== 'nagant_1895'
      );
    })!;
    expect(row).toBeTruthy();
    expect(buyItem(db, gameData, SHOP.id, row.itemId)).toEqual({
      ok: false,
      error: 'out_of_stock',
    });
  });

  it('keeps level 1-2 everywhere and level 6 only inside the city band', () => {
    const leather = gameData.items.items.find((item) => item.id === 'leather_jacket')!;
    const ak74 = gameData.items.items.find((item) => item.id === 'ak74')!;
    const an94 = gameData.items.items.find((item) => item.id === 'an94')!;
    expect(isVisibleBaseItem(gameData, SHOP, leather)).toBe(true);
    // Zarya is a level 1-5 city; its level-6 stock is no longer on the counter.
    expect(isVisibleBaseItem(gameData, SHOP, ak74)).toBe(false);
    expect(isVisibleBaseItem(gameData, SHOP, an94)).toBe(false);
    const pepel = getShop(gameData, 'pepel_shop')!;
    expect(isVisibleBaseItem(gameData, pepel, ak74)).toBe(false);
    const starter = gameData.items.items.find((item) => item.id === 'm1911a1')!;
    expect(isVisibleBaseItem(gameData, pepel, starter)).toBe(true);
  });

  it('does not sell event-only gear without an active offer', () => {
    const result = buyItem(db, gameData, SHOP.id, 'an94');
    expect(result).toEqual({ ok: false, error: 'out_of_stock' });
  });

  it('sells the offered item once and marks the offer sold', () => {
    const now = new Date();
    const offers = ensureShopOffers(db, gameData, SHOP, now, () => 0);
    const offer = offers[0];
    updateCharacter(db, {
      id: 1, level: 22, str: 50, agi: 50, int: 50, end: 50, per: 50, intel: 50, money: 200000,
    });
    const result = buyItem(db, gameData, SHOP.id, offer.itemId);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(getInventory(db).some((row) => row.itemId === offer.itemId)).toBe(true);
    const second = buyItem(db, gameData, SHOP.id, offer.itemId);
    expect(second).toEqual({ ok: false, error: 'out_of_stock' });
  });

  it('turns an expired offer into a caravan and pays it once on claim', () => {
    const now = new Date();
    const offer = ensureShopOffers(db, gameData, SHOP, now, () => 0)[0];
    const later = new Date(now.getTime() + 5 * 60 * 60 * 1000);
    ensureShopOffers(db, gameData, SHOP, later, () => 0);
    const probe = getCaravan(db, 1);
    const locationId = probe?.locationId ?? 'ash_road';
    const caravans = listCaravans(db, locationId, later);
    expect(caravans.length).toBeGreaterThan(0);
    const caravan = caravans.find((entry) => entry.itemId === offer.itemId)!;
    expect(caravan).toBeTruthy();
    expect(caravan.mobIds.length).toBeGreaterThan(0);

    const claimed = claimCaravan(db, gameData.items.items, caravan.id, 1);
    expect(claimed).toBe(offer.itemId);
    expect(getCaravan(db, caravan.id)?.status).toBe('robbed');
    expect(claimCaravan(db, gameData.items.items, caravan.id, 1)).toBeNull();
  });

  it('pays the caravan item through a real battle victory', () => {
    const now = new Date();
    const offer = ensureShopOffers(db, gameData, SHOP, now, () => 0)[0];
    ensureShopOffers(db, gameData, SHOP, new Date(now.getTime() + 5 * 60 * 60 * 1000), () => 0);
    const all = listCaravans(db, getCaravan(db, 1)?.locationId ?? 'ash_road', now);
    const caravan = all.find((entry) => entry.itemId === offer.itemId)!;
    const character = getCharacter(db)!;
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: caravan.mobIds,
      lang: 'ru',
      maxMobs: 5,
      requireWeapon: true,
      skipLevelCheck: true,
      caravan: {
        id: caravan.id,
        locationId: caravan.locationId,
        itemId: caravan.itemId,
      },
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const state = started.state;
    expect(state.context.caravanId).toBe(caravan.id);
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    for (const participant of state.participants) {
      if (participant.kind === 'mob') participant.hp = 0;
    }
    runWithCharacter(character.id, () =>
      syncAfterBattle({
        db,
        state,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config: gameData.battleConfig,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
        rng: () => 0,
        perks: gameData.perks.perks,
        professions: gameData.professions.professions,
        quests: gameData.quests.quests,
        dungeons: gameData.dungeons.dungeons,
        missions: gameData.missions?.missions ?? [],
        contracts: gameData.contracts?.contracts ?? [],
        militaryRanks: gameData.militaryRanks?.ranks ?? [],
      }),
    );
    expect(getInventory(db).some((row) => row.itemId === caravan.itemId)).toBe(true);
    expect(getCaravan(db, caravan.id)?.status).toBe('robbed');
  });

  it('exposes event offers through the shop API and buys them', async () => {
    const now = new Date();
    const offer = ensureShopOffers(db, gameData, SHOP, now, () => 0)[0];
    updateCharacter(db, {
      id: 1, level: 22, str: 50, agi: 50, int: 50, end: 50, per: 50, intel: 50, money: 200000,
    });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/shop/soviet_base_shop' });
    expect(res.statusCode).toBe(200);
    const listed = res.json().shop.items.find(
      (item: { itemId: string }) => item.itemId === offer.itemId,
    );
    expect(listed?.eventOffer).toBe(true);
    expect(listed?.stock).toBe(1);
    const bought = await app.inject({
      method: 'POST',
      url: '/api/shop/soviet_base_shop/buy',
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    await app.close();
  });

  it('despawns an unrobbed caravan after its own timer', () => {
    const now = new Date();
    const offer = ensureShopOffers(db, gameData, SHOP, now, () => 0)[0];
    const later = new Date(now.getTime() + 5 * 60 * 60 * 1000);
    ensureShopOffers(db, gameData, SHOP, later, () => 0);
    const probe = getCaravan(db, 1);
    const caravan = listCaravans(db, probe?.locationId ?? 'ash_road', later).find(
      (entry) => entry.itemId === offer.itemId,
    )!;
    ensureShopOffers(db, gameData, SHOP, new Date(later.getTime() + 3 * 60 * 60 * 1000), () => 0);
    expect(getCaravan(db, caravan.id)?.status).toBe('escaped');
  });
});
