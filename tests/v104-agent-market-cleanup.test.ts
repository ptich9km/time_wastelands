// v1.04perf: stale simulated-market rows are pruned without touching player rows.

import path from 'node:path';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter } from '../server/game/entities/character';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { insertLot, insertOrder, listLots, listOrders } from '../server/db/shop-lot-repo';
import {
  AGENT_MARKET_TTL_MS,
  ensureAgents,
  pruneAgentMarket,
} from '../server/game/world/agents';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Хозяин рынка',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  ensureAgents(db, gameData, () => 0.5);
});

afterEach(() => {
  db.close();
});

describe('v1.04perf agent market pruning', () => {
  it('expires only stale agent orders/lots and refunds order escrow', () => {
    const now = 1_800_000_000_000;
    const old = new Date(now - AGENT_MARKET_TTL_MS - 1000).toISOString();
    const fresh = new Date(now - 1000).toISOString();
    const agent = listAgents(db)[0]!;
    const shopId = gameData.shops.shops[0]!.id;
    const characterId = 1;
    agent.wealth = 500;
    agent.locationId = agent.homeId;
    saveAgent(db, agent);

    const staleAgentOrder = insertOrder(db, {
      shopId,
      itemId: 'scrap_metal',
      buyerCharacterId: null,
      buyerAgentId: agent.id,
      qty: 3,
      remaining: 2,
      price: 10,
      createdAt: old,
    });
    const freshAgentOrder = insertOrder(db, {
      shopId,
      itemId: 'scrap_metal',
      buyerCharacterId: null,
      buyerAgentId: agent.id,
      qty: 1,
      remaining: 1,
      price: 10,
      createdAt: fresh,
    });
    const stalePlayerOrder = insertOrder(db, {
      shopId,
      itemId: 'scrap_metal',
      buyerCharacterId: characterId,
      buyerAgentId: null,
      qty: 1,
      remaining: 1,
      price: 10,
      createdAt: old,
    });
    const staleAgentLot = insertLot(db, {
      shopId,
      itemId: 'scrap_metal',
      sellerId: -1,
      sellerName: 'Бот',
      qty: 1,
      price: 5,
      createdAt: old,
    });
    const freshAgentLot = insertLot(db, {
      shopId,
      itemId: 'scrap_metal',
      sellerId: -1,
      sellerName: 'Бот',
      qty: 1,
      price: 5,
      createdAt: fresh,
    });
    const stalePlayerLot = insertLot(db, {
      shopId,
      itemId: 'scrap_metal',
      sellerId: characterId,
      sellerName: 'Хозяин рынка',
      qty: 1,
      price: 5,
      createdAt: old,
    });

    const pruned = pruneAgentMarket(db, now);
    expect(pruned).toEqual({ orders: 1, lots: 0 });

    const orderIds = listOrders(db, shopId).map((order) => order.id);
    expect(orderIds).toContain(freshAgentOrder);
    expect(orderIds).toContain(stalePlayerOrder);
    expect(orderIds).not.toContain(staleAgentOrder);

    const lotIds = listLots(db, shopId).map((lot) => lot.id);
    expect(lotIds).toContain(freshAgentLot);
    expect(lotIds).toContain(stalePlayerLot);
    // v1.51: lots stay until purchased by a player or a bot, never TTL-swept.
    expect(lotIds).toContain(staleAgentLot);

    // Remaining escrow (2 × 10) is refunded to the agent.
    expect(listAgents(db).find((entry) => entry.id === agent.id)!.wealth).toBe(520);
  });
});
