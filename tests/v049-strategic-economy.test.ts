// v0.49: strategic resources feed shops and caravans.
// Low supplies shrink the NPC counter and raise buy prices; robbing a caravan
// pays supplies/scrap/polymer back into the player's faction stockpile.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { addItem } from '../server/db/inventory-repo';
import { addAgentItem, takeAgentItem } from '../server/db/agent-item-repo';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { AGENT_TICK_MS, ensureAgentTick } from '../server/game/world/agents';
import { getShop } from '../server/db/shop-repo';
import { getShopState } from '../server/db/shop-repo';
import { insertCaravan, insertOffer } from '../server/db/shop-offer-repo';
import { claimCaravan } from '../server/game/economy/caravans';
import {
  getShopBuyContext,
  prepareShopStock,
} from '../server/game/economy/shop';
import { ensureStrategySeeded } from '../server/game/world/strategy';
import {
  getFactionStrategy,
  saveFactionStrategy,
} from '../server/db/strategy-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Снабженец',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  ensureStrategySeeded(db, gameData);
});

afterEach(() => {
  db.close();
});

const SHOP = getShop(gameData, 'soviet_base_shop')!;

describe('v0.49 strategic shops', () => {
  it('shrinks the NPC counter and raises prices when supplies run out', () => {
    const base = SHOP.stock.find((entry) => entry.itemId === 'medkit')!.baseQty;
    const high = getFactionStrategy(db, 'soviet')!;
    saveFactionStrategy(db, { ...high, supplies: 160 });
    prepareShopStock(db, gameData, SHOP);
    const highStock = getShopState(db, SHOP.id).find((row) => row.itemId === 'medkit')!.stock;
    const highContext = getShopBuyContext(db, gameData, SHOP);

    saveFactionStrategy(db, { ...high, supplies: 0 });
    // Force the next restock window: the strategic multiplier is applied only
    // when the counter is rebuilt.
    db.prepare('UPDATE shop_state SET restocked_at = ? WHERE shop_id = ?').run(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      SHOP.id,
    );
    prepareShopStock(db, gameData, SHOP);
    const lowStock = getShopState(db, SHOP.id).find((row) => row.itemId === 'medkit')!.stock;
    const lowContext = getShopBuyContext(db, gameData, SHOP);
    expect(highStock).toBe(base);
    expect(lowStock).toBe(Math.max(0, Math.floor(base * 0.5)));
    expect(lowContext.eventFactionMult).toBeGreaterThan(highContext.eventFactionMult);
  });

  it('lets agent production draw scrap and polymer from the faction stockpile', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const producer = listAgents(db).find((agent) => agent.archetype === 'producer')!;
    db.prepare('UPDATE world_agents SET home_id = ? WHERE id = ?').run('soviet_base', producer.id);
    producer.locationId = 'soviet_base';
    saveAgent(db, producer);
    takeAgentItem(db, producer.id, 'scrap_metal', 999);
    takeAgentItem(db, producer.id, 'polymer', 999);
    addAgentItem(db, producer.id, 'wood', 20);
    addAgentItem(db, producer.id, 'sulfur', 20);
    const before = getFactionStrategy(db, 'soviet')!;
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, () => 0.01);
    const after = getFactionStrategy(db, 'soviet')!;
    expect(after.scrap < before.scrap || after.polymer < before.polymer).toBe(true);
  });

  it('pays strategic resources when a caravan is robbed', () => {    const before = getFactionStrategy(db, 'soviet')!;
    const now = new Date();
    const offer = insertOffer(
      db,
      SHOP.id,
      'medkit',
      now,
      new Date(now.getTime() + 60 * 60 * 1000),
    );
    const caravan = insertCaravan(db, {
      offerId: offer.id,
      shopId: SHOP.id,
      itemId: 'medkit',
      locationId: 'ash_road',
      mobIds: ['bandit_scout'],
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    });
    addItem(db, 'medkit', 0);
    const itemId = claimCaravan(db, gameData.items.items, caravan.id, 1, 'soviet');
    expect(itemId).toBe('medkit');
    const after = getFactionStrategy(db, 'soviet')!;
    expect(after.supplies).toBe(before.supplies + 5);
    expect(after.scrap).toBe(before.scrap + 3);
    expect(after.polymer).toBe(before.polymer + 3);
  });
});
