// v0.34: market depth (lots), buy contracts, advanced agent trade and the
// level-cap wipe.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { getShop } from '../server/db/shop-repo';
import {
  getOrder,
  insertLot,
  insertOrder,
  listLots,
  listOrders,
} from '../server/db/shop-lot-repo';
import { buyItem, sellItem } from '../server/game/economy/shop';
import { shopRoutes } from '../server/api/shop';
import { agentRoutes } from '../server/api/agents';
import {
  agentTradeOffers,
  ensureAgentTick,
  isAdvancedAgent,
  postAgentOrder,
  wipeAgentIfCapped,
} from '../server/game/world/agents';
import { addAgentItem, getAgentItemQty } from '../server/db/agent-item-repo';
import { getAgent, listAgents, saveAgent } from '../server/db/agent-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { runWithCharacter } from '../server/db/context';
import { registerAccount } from '../server/auth/accounts';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Торговец',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

const SHOP = getShop(gameData, 'zarya_shop')!;

describe('v0.34 lots', () => {
  it('buys the cheapest lot first', () => {
    updateCharacter(db, { id: 1, money: 1000 });
    insertLot(db, { shopId: SHOP.id, itemId: 'medkit', sellerId: 1, sellerName: 'A', qty: 1, price: 2 });
    insertLot(db, { shopId: SHOP.id, itemId: 'medkit', sellerId: 2, sellerName: 'B', qty: 1, price: 1 });
    const result = buyItem(db, gameData, SHOP.id, 'medkit', 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      // 1 + 2, cheaper than the NPC medkit price.
      expect(result.character.money).toBe(997);
    }
    expect(listLots(db, SHOP.id, 'medkit')).toHaveLength(0);
  });

  it('buys a player lot even when the shop never stocked the item', () => {
    updateCharacter(db, { id: 1, money: 1000 });
    const expected = gameData.items.items.find(
      (item) =>
        !SHOP.stock.some((entry) => entry.itemId === item.id)
        && item.type === 'misc'
        && !item.tags.some((tag) => tag.startsWith('faction:'))
        && (!item.requirements || Object.keys(item.requirements).length === 0),
    )!;
    insertLot(db, {
      shopId: SHOP.id,
      itemId: expected.id,
      sellerId: 2,
      sellerName: 'B',
      qty: 1,
      price: 50,
    });
    const result = buyItem(db, gameData, SHOP.id, expected.id, 1);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.character.money).toBe(950);
    expect(listLots(db, SHOP.id, expected.id)).toHaveLength(0);
  });

  it('sells several units of a stack through the API', async () => {
    updateCharacter(db, { id: 1, money: 0 });
    const row = addItem(db, 'medkit', 3);
    const startQty = row.qty;
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/shop/${SHOP.id}/sell`,
      payload: { inventoryId: row.id, qty: 2 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().character.money).toBeGreaterThan(0);
    const remaining = db.prepare('SELECT qty FROM inventory WHERE id = ?').get(row.id) as { qty: number };
    expect(remaining.qty).toBe(startQty - 2);
    const tooMany = await app.inject({
      method: 'POST',
      url: `/api/shop/${SHOP.id}/sell`,
      payload: { inventoryId: row.id, qty: startQty + 5 },
    });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('invalid_qty');
    await app.close();
  });

  it('shows every lot of an item through the API', async () => {
    insertLot(db, { shopId: SHOP.id, itemId: 'medkit', sellerId: 1, sellerName: 'A', qty: 2, price: 30 });
    insertLot(db, { shopId: SHOP.id, itemId: 'medkit', sellerId: 2, sellerName: 'B', qty: 1, price: 10 });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);
    const res = await app.inject({
      method: 'GET',
      url: `/api/shop/${SHOP.id}/lots?itemId=medkit`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().lots.map((lot: { price: number }) => lot.price)).toEqual([10, 30]);
    await app.close();
  });
});

describe('v0.34 buy contracts', () => {
  it('creates a contract, charges the buyer and fills it on sale', () => {
    updateCharacter(db, { id: 1, money: 1000 });
    // An AI buyer: the seller must not fill their own order.
    const orderId = insertOrder(db, {
      shopId: SHOP.id,
      itemId: 'medkit',
      buyerCharacterId: null,
      buyerAgentId: 999,
      qty: 2,
      remaining: 2,
      price: 60,
    });
    // Simulate the deposit taken by the API.
    updateCharacter(db, { id: 1, money: 880 });
    const row = addItem(db, 'medkit', 1);
    const sold = sellItem(db, gameData, SHOP.id, row.id);
    expect(sold.ok).toBe(true);
    if (sold.ok) expect(sold.price).toBe(60);
    const order = getOrder(db, orderId)!;
    expect(order.remaining).toBe(1);
    // The contract took the unit, so no lot was created.
    expect(listLots(db, SHOP.id, 'medkit')).toHaveLength(0);
  });

  it('falls back to the shelf when the character buyer has no room', () => {
    const buyerAccount = registerAccount(db, 'buyer', 'secret1');
    if (!buyerAccount.ok) throw new Error('account');
    const buyer = createCharacter(db, {
      name: 'Покупатель',
      startLocationId: 'zarya',
      accountId: buyerAccount.account.id,
      items: gameData.items.items,
      newGame: true,
    });
    // Fill the buyer's pockets with unique gear so a medkit cannot be added.
    runWithCharacter(buyer.id, () => {
      const weapons = gameData.items.items.filter((item) => item.type === 'weapon').slice(0, 20);
      for (const weapon of weapons) addItem(db, weapon.id, 1, null, [], true);
    });
    updateCharacter(db, { id: 1, money: 1000 });
    const orderId = insertOrder(db, {
      shopId: SHOP.id,
      itemId: 'medkit',
      buyerCharacterId: buyer.id,
      buyerAgentId: null,
      qty: 1,
      remaining: 1,
      price: 500,
    });
    const row = addItem(db, 'medkit', 1);
    const sold = sellItem(db, gameData, SHOP.id, row.id);
    expect(sold.ok).toBe(true);
    // The contract was not filled, so the unit goes on the shelf at the
    // normal sell price instead of paying out money the buyer can refund.
    expect(getOrder(db, orderId)?.remaining).toBe(1);
    expect(listLots(db, SHOP.id, 'medkit')).toHaveLength(1);
    if (sold.ok) expect(sold.price).toBeLessThan(500);
  });

  it('creates and cancels a contract through the API with a refund', async () => {
    updateCharacter(db, { id: 1, money: 1000 });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(shopRoutes);

    const created = await app.inject({
      method: 'POST',
      url: `/api/shop/${SHOP.id}/orders`,
      payload: { itemId: 'medkit', qty: 2, price: 100 },
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().character.money).toBe(800);
    const orderId = created.json().orderId;

    const cancelled = await app.inject({
      method: 'DELETE',
      url: `/api/shop/${SHOP.id}/orders/${orderId}`,
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().character.money).toBe(1000);
    expect(getOrder(db, orderId)).toBeNull();
    await app.close();
  });
});

describe('v0.34 AI contracts', () => {
  it('lets an advanced producer post an order a player can fill', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.level = 12;
    agent.wealth = 10000;
    saveAgent(db, agent);
    expect(postAgentOrder(db, gameData, agent, () => 0)).toBe(true);
    const orders = listOrders(db, SHOP.id);
    expect(orders.length).toBeGreaterThan(0);
    const order = orders[0];
    expect(order.buyerAgentId).toBe(agent.id);

    // The player sells the requested resource into the contract.
    updateCharacter(db, { id: 1, money: 0 });
    const row = addItem(db, order.itemId, 1);
    const sold = sellItem(db, gameData, SHOP.id, row.id);
    expect(sold.ok).toBe(true);
    if (sold.ok) expect(sold.price).toBe(order.price);
    expect(getOrder(db, order.id)?.remaining).toBe(order.remaining - 1);
  });
});

describe('v0.34 advanced agents', () => {
  it('marks level 10+ agents advanced and wipes them at the cap', () => {
    expect(isAdvancedAgent({ level: 9 })).toBe(false);
    expect(isAdvancedAgent({ level: 10 })).toBe(true);
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.level = 22;
    agent.xp = 999999;
    expect(wipeAgentIfCapped(agent)).toBe(true);
    expect(agent.level).toBe(1);
    expect(agent.gearTier).toBe(1);
    expect(agent.wealth).toBe(0);
  });

  it('offers only real stock at double the base price', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.level = 12;
    agent.gearTier = 4;
    saveAgent(db, agent);
    // The producer already has a medkit; add three more legal units.
    addAgentItem(db, agent.id, 'bandage', 2);
    addAgentItem(db, agent.id, 'ammo_light', 2);
    addAgentItem(db, agent.id, 'ammo_medium', 2);
    const offers = agentTradeOffers(db, agent, gameData.items.items);
    expect(offers).toHaveLength(4);
    for (const offer of offers) {
      const item = gameData.items.items.find((entry) => entry.id === offer.itemId)!;
      expect(offer.price).toBe(item.price * 2);
      expect(offer.qty).toBeGreaterThan(0);
    }
  });

  it('sells through the API, transfers money and depletes stock', async () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.level = 12;
    agent.gearTier = 4;
    agent.wealth = 0;
    saveAgent(db, agent);
    addAgentItem(db, agent.id, 'bandage', 2);
    addAgentItem(db, agent.id, 'ammo_light', 2);
    addAgentItem(db, agent.id, 'ammo_medium', 2);
    updateCharacter(db, {
      id: 1,
      location_id: agent.locationId,
      money: 50000,
    });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(agentRoutes);
    const trade = await app.inject({
      method: 'GET',
      url: `/api/agents/${agent.id}/trade`,
    });
    expect(trade.statusCode).toBe(200);
    expect(trade.json().offers).toHaveLength(4);
    const offer = trade.json().offers[0];
    const stockBefore = getAgentItemQty(db, agent.id, offer.itemId);
    const bought = await app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/trade/buy`,
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    expect(bought.json().character.money).toBe(50000 - offer.price);
    expect(getAgentItemQty(db, agent.id, offer.itemId)).toBe(stockBefore - 1);
    expect(getAgent(db, agent.id)!.wealth).toBe(offer.price);
    await app.close();
  });
});
