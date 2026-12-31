// v0.99 audit fixes: pricing/loot/order guards and battle integration regressions.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { registerAccount } from '../server/auth/accounts';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { runWithCharacter } from '../server/db/context';
import { getShop } from '../server/db/shop-repo';
import { buyItem, sellItem, minimumShopBuyPrice } from '../server/game/economy/shop';
import {
  ensureOfficeBlueprints,
  officeBlueprintPrices,
  officeBlueprintPriceFor,
  officeBlueprintTier,
} from '../server/game/entities/office-blueprints';
import { dismantleYield, SALVAGE_MATERIAL_IDS } from '../server/game/items/dismantle';
import { vendorSellValue } from '../server/game/economy/vendor';
import {
  getOrder,
  insertLot,
  insertOrder,
  listLots,
  listOrders,
  takeFromLot,
} from '../server/db/shop-lot-repo';
import { getActiveOfferForItem, insertOffer } from '../server/db/shop-offer-repo';
import { playerResourceSellItems, sellResourceToMiner } from '../server/game/world/nearby-trade';
import { ensureAgentTick, postAgentOrder } from '../server/game/world/agents';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { rollRecipeDrops } from '../server/game/battle/sync';
import type { BattleState } from '../server/game/battle/state';
import { buildBattleState } from '../server/game/battle/start';
import { effectiveItemForDisplay } from '../server/game/items/display';
import {
  armorRadiationProtection,
  getRadiationProtection,
} from '../server/game/entities/radiation';
import { missionRoutes } from '../server/api/missions';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const SHOP = getShop(gameData, 'zarya_shop')!;

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Аудитор',
    startLocationId: 'zarya',
    items,
    newGame: true,
  });
});

afterEach(() => {
  db.close();
});

function makeBuyer(login: string) {
  const account = registerAccount(db, login, 'secret1');
  if (!account.ok) throw new Error('account');
  return createCharacter(db, {
    name: 'Покупатель',
    startLocationId: 'zarya',
    accountId: account.account.id,
    items,
    newGame: true,
  });
}

describe('v0.99 office blueprint prices', () => {
  it('prices scrolls from their output gear tier, not the level-less scroll item', () => {
    const highTier = items.find(
      (item) =>
        item.type === 'recipe' &&
        !(item.tags ?? []).includes('lab') &&
        !(item.tags ?? []).some((tag) => tag.startsWith('faction:')) &&
        officeBlueprintTier(gameData, item.id) > 1,
    );
    expect(highTier).toBeTruthy();
    if (!highTier) return;
    const tier = officeBlueprintTier(gameData, highTier.id);
    expect(officeBlueprintPrices(tier).money).toBeGreaterThan(officeBlueprintPrices(1).money);
    const offers = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now: 1_000_000,
      rng: () => 0.3,
    });
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      // v1.99.5: backpack blueprints carry the user-priced rule instead of the
      // generic tier formula.
      const expected = offer.itemId.includes('backpack')
        ? officeBlueprintPriceFor(gameData, offer.itemId)
        : officeBlueprintPrices(officeBlueprintTier(gameData, offer.itemId));
      expect(offer.priceMoney, offer.itemId).toBe(expected.money);
      expect(offer.priceTokens, offer.itemId).toBe(expected.tokens);
    }
  });

  it('exposes pellets, tags and armor resistances in the mission API blueprint payload', async () => {
    const now = Date.now();
    // Seed a known high-tier scroll offer for the office response.
    const scroll = items.find(
      (item) =>
        item.type === 'recipe' &&
        !(item.tags ?? []).includes('lab') &&
        !(item.tags ?? []).some((tag) => tag.startsWith('faction:')) &&
        officeBlueprintTier(gameData, item.id) >= 2,
    )!;
    ensureOfficeBlueprints(db, gameData, 'pepel', { now, rng: () => 0 });
    db.prepare('DELETE FROM office_blueprints WHERE office_location_id = ?').run('pepel');
    const recipeId = (scroll as { recipeId: string }).recipeId;
    const output = gameData.recipes.recipes.find((entry) => entry.id === recipeId)!.output.itemId;
    const outputItem = byId.get(output)!;
    const price = officeBlueprintPrices(officeBlueprintTier(gameData, scroll.id));
    db.prepare(
      `INSERT INTO office_blueprints
         (office_location_id, item_id, price_money, price_tokens, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      'pepel',
      scroll.id,
      price.money,
      price.tokens,
      new Date(now).toISOString(),
      new Date(now + 3600_000).toISOString(),
    );
    updateCharacter(db, { id: 1, location_id: 'pepel' });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(missionRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/missions' });
    expect(res.statusCode).toBe(200);
    const row = res.json().blueprints[0];
    expect(row.tier).toBe(officeBlueprintTier(gameData, scroll.id));
    expect(row.output).toBeTruthy();
    if (outputItem.type === 'weapon') {
      expect(row.output.pellets).toBe(outputItem.pellets ?? 1);
      expect(row.output.tags).toEqual(outputItem.tags);
    } else if (outputItem.type === 'armor') {
      expect(row.output.energyArmor).toEqual(outputItem.energyArmor);
      expect(row.output.radiationProtection).toBe(outputItem.radiationProtection);
    }
    await app.close();
  });
});

describe('v0.99 loot and dismantle guards', () => {
  it('never drops faction or lab scrolls from regular battles', () => {
    const boss = gameData.mobs.mobs.find((mob) => mob.tags.includes('boss_candidate'))!;
    const state = {
      participants: [
        {
          kind: 'mob',
          refId: boss.id,
          hp: 0,
          side: 'enemy',
          isElite: false,
          isGolden: false,
        },
      ],
    } as unknown as BattleState;
    let call = 0;
    const rng = () => {
      call += 1;
      if (call % 2 === 1) return 0;
      return (call * 0.137) % 1;
    };
    for (let i = 0; i < 20; i += 1) {
      const drops = rollRecipeDrops(state, [boss], items, rng);
      for (const drop of drops) {
        const item = byId.get(drop.itemId)!;
        expect(item.type).toBe('recipe');
        expect(item.tags ?? []).not.toContain('lab');
        expect((item.tags ?? []).some((tag) => tag.startsWith('faction:'))).toBe(false);
      }
    }
  });

  it('dismantle yields vendor-value materials so crafting a gun cannot be resold for profit', () => {
    const sniper = byId.get('bone_sniper')!;
    const salvageValue = dismantleYield(sniper).reduce(
      (sum, entry) => sum + (byId.get(entry.itemId)?.price ?? 0) * entry.qty,
      0,
    );
    expect(salvageValue).toBeLessThanOrEqual(vendorSellValue(sniper));
    for (const recipe of gameData.recipes.recipes) {
      const output = byId.get(recipe.output.itemId);
      if (
        !output ||
        output.type === 'recipe' ||
        (output.tags ?? []).includes('resource') ||
        (SALVAGE_MATERIAL_IDS as readonly string[]).includes(output.id) ||
        output.id === 'rope'
      ) {
        continue;
      }
      const inputValue = recipe.inputs.reduce(
        (sum, entry) => sum + (byId.get(entry.itemId)?.price ?? 0) * entry.qty,
        0,
      );
      const yieldValue = dismantleYield(output).reduce(
        (sum, entry) => sum + (byId.get(entry.itemId)?.price ?? 0) * entry.qty,
        0,
      );
      expect(yieldValue, recipe.id).toBeLessThanOrEqual(inputValue);
    }
  });
});

describe('v0.99 market and trade guards', () => {
  it('caps miner resource buyback at the cheapest shop shelf price', () => {
    db.prepare("UPDATE characters SET profession = 'trader' WHERE id = 1").run();
    for (const perkId of ['rich_man', 'negotiator', 'magnate', 'wasteland_king']) {
      db.prepare(
        'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (1, ?)',
      ).run(perkId);
    }
    const scrap = byId.get('scrap_metal')!;
    const cap = minimumShopBuyPrice(db, gameData, scrap);
    expect(cap).toBeLessThan(Math.round(scrap.price * 0.65));
    const row = addItem(db, 'scrap_metal', 10);
    const listed = playerResourceSellItems(db, gameData).find((entry) => entry.inventoryId === row.id)!;
    expect(listed.price).toBe(cap);
    const sold = sellResourceToMiner(db, gameData, row.id, 10);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.price).toBe(cap * 10);
  });

  it('caps AI resource buy orders at the cheapest shelf price', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agent = listAgents(db)[0];
    agent.level = 12;
    agent.wealth = 10_000;
    saveAgent(db, agent);
    expect(postAgentOrder(db, gameData, agent, () => 0.9)).toBe(true);
    const shop = gameData.shops.shops.find((entry) => entry.locationId === agent.homeId)!;
    const order = listOrders(db, shop.id).find((entry) => entry.buyerAgentId === agent.id)!;
    expect(order.itemId).toBe('rare_crystal');
    const cap = minimumShopBuyPrice(db, gameData, byId.get('rare_crystal')!);
    expect(order.price).toBeLessThanOrEqual(cap);
    expect(order.price).toBeLessThan(750);
  });

  it('keeps a partially consumed lot instead of deleting the remainder', () => {
    const id = insertLot(db, {
      shopId: SHOP.id,
      itemId: 'medkit',
      sellerId: 1,
      sellerName: 'A',
      qty: 3,
      price: 5,
    });
    takeFromLot(db, id, 1);
    expect(listLots(db, SHOP.id, 'medkit')).toMatchObject([{ id, qty: 2 }]);
    takeFromLot(db, id, 2);
    expect(listLots(db, SHOP.id, 'medkit')).toHaveLength(0);
  });

  it('does not mark an event offer sold when the buyer takes a cheaper lot', () => {
    updateCharacter(db, { id: 1, money: 1000 });
    const now = new Date();
    insertOffer(db, SHOP.id, 'medkit', now, new Date(now.getTime() + 3600_000));
    insertLot(db, {
      shopId: SHOP.id,
      itemId: 'medkit',
      sellerId: 2,
      sellerName: 'B',
      qty: 1,
      price: 1,
    });
    const bought = buyItem(db, gameData, SHOP.id, 'medkit', 1);
    expect(bought.ok).toBe(true);
    expect(getActiveOfferForItem(db, SHOP.id, 'medkit')).not.toBeNull();
    expect(listLots(db, SHOP.id, 'medkit')).toHaveLength(0);
  });

  it('never turns a partial ammo pack into a full pack through an order or a lot', () => {
    const row = addItem(db, 'ammo_light', 1);
    db.prepare('UPDATE inventory SET rounds = 3 WHERE id = ?').run(row.id);
    const orderId = insertOrder(db, {
      shopId: SHOP.id,
      itemId: 'ammo_light',
      buyerCharacterId: null,
      buyerAgentId: 999,
      qty: 1,
      remaining: 1,
      price: 999,
    });
    const sold = sellItem(db, gameData, SHOP.id, row.id);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(getOrder(db, orderId)?.remaining).toBe(1);
    expect(sold.price).toBeLessThan(999);
    const lots = listLots(db, SHOP.id, 'ammo_light');
    expect(lots).toHaveLength(1);
    expect(JSON.parse(lots[0].metaJson!)).toMatchObject({ rounds: 3 });

    updateCharacter(db, { id: 1, money: 1000 });
    const bought = buyItem(db, gameData, SHOP.id, 'ammo_light', 1);
    expect(bought.ok).toBe(true);
    const after = getInventory(db).find((entry) => entry.itemId === 'ammo_light')!;
    expect(after.qty).toBe(1);
    expect(after.rounds).toBe(3);
  });

  it('preserves condition, upgrades and quality when a buy order or lot changes hands', () => {
    const buyer = makeBuyer('traderbuyer');
    updateCharacter(db, { id: buyer.id, money: 50_000 });
    const sellerWeapon = addItem(db, 'ak47', 1, null, [], true, 'purple');
    db.prepare(
      `UPDATE inventory SET durability = 7, durability_max = 50, upgrade_accuracy = 2,
         upgrade_magazine = 1, upgrade_range = 3 WHERE id = ?`,
    ).run(sellerWeapon.id);
    const orderId = insertOrder(db, {
      shopId: SHOP.id,
      itemId: 'ak47',
      buyerCharacterId: buyer.id,
      buyerAgentId: null,
      qty: 1,
      remaining: 1,
      price: 5000,
    });
    const sold = sellItem(db, gameData, SHOP.id, sellerWeapon.id);
    expect(sold.ok).toBe(true);
    expect(getOrder(db, orderId)).toBeNull();
    const delivered = runWithCharacter(buyer.id, () =>
      getInventory(db).find((entry) => entry.itemId === 'ak47')!,
    );
    expect(delivered).toMatchObject({
      quality: 'purple',
      durability: 7,
      durabilityMax: 50,
      upgradeAccuracy: 2,
      upgradeMagazine: 1,
      upgradeRange: 3,
    });

    const sellerArmor = addItem(db, 'leather_jacket', 1, null, [], true, 'blue');
    db.prepare('UPDATE inventory SET durability = 4, durability_max = 40 WHERE id = ?').run(
      sellerArmor.id,
    );
    const listed = sellItem(db, gameData, SHOP.id, sellerArmor.id);
    expect(listed.ok).toBe(true);
    const lot = listLots(db, SHOP.id, 'leather_jacket')[0];
    expect(lot).toBeTruthy();
    const bought = runWithCharacter(buyer.id, () =>
      buyItem(db, gameData, SHOP.id, 'leather_jacket', 1),
    );
    expect(bought.ok).toBe(true);
    const armorAfter = runWithCharacter(buyer.id, () =>
      getInventory(db).find((entry) => entry.itemId === 'leather_jacket')!,
    );
    expect(armorAfter).toMatchObject({
      quality: 'blue',
      durability: 4,
      durabilityMax: 40,
    });
  });
});

describe('v0.99 battle integration and display regressions', () => {
  it('includes the radiation_immunity perk in the player battle resistance', () => {
    const before = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      items,
      [],
      gameData.battleConfig,
    ).participants.find((entry) => entry.kind === 'player')!;
    db.prepare(
      'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (1, ?)',
    ).run('radiation_immunity');
    const after = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      items,
      [],
      gameData.battleConfig,
    ).participants.find((entry) => entry.kind === 'player')!;
    expect((after.radiationResist ?? 0) - (before.radiationResist ?? 0)).toBe(50);
    expect(after.radiationResist).toBeLessThanOrEqual(100);
  });

  it('scales displayed energy armor by quality and condition like physical armor', () => {
    const armor = items
      .filter((item) => item.type === 'armor' && (item.energyArmor?.torso ?? 0) > 0)
      .sort((a, b) => {
        const aVal = a.type === 'armor' ? (a.energyArmor?.torso ?? 0) : 0;
        const bVal = b.type === 'armor' ? (b.energyArmor?.torso ?? 0) : 0;
        return bVal - aVal;
      })[0]!;
    const baseTorso = armor.type === 'armor' ? armor.energyArmor!.torso : 0;
    const durability = armor.type === 'armor' ? armor.durability : 1;
    const condition = {
      current: Math.max(1, Math.floor(durability * 0.1)),
      max: durability,
      base: durability,
      accuracy: 0,
      magazine: 0,
      range: 0,
      damage: 0,
    };
    const shown = effectiveItemForDisplay(armor, condition, 'yellow', gameData.battleConfig.itemCondition);
    expect(shown.type).toBe('armor');
    if (shown.type !== 'armor') return;
    const scaled = Math.round(baseTorso * 1.3);
    // v1.96.2: 10% condition sits in the red band — the armor multiplier is
    // `armorDamagedMult` (0.5), not the weapon `criticalDamageMult`.
    const expected = Math.round(
      scaled * gameData.battleConfig.itemCondition.armorDamagedMult,
    );
    expect(shown.energyArmor!.torso).toBe(expected);
    expect(shown.energyArmor!.torso).toBeLessThan(baseTorso);
  });

  it('scales radiation protection with armor quality in battle, character and display', () => {
    const armor = byId.get('leather_jacket');
    expect(armor?.type).toBe('armor');
    if (!armor || armor.type !== 'armor') return;
    const base = armor.radiationProtection ?? 0;
    expect(base).toBeGreaterThan(0);
    expect(armorRadiationProtection(armor, 'common')).toBe(base);
    expect(armorRadiationProtection(armor, 'purple')).toBe(Math.round(base * 1.5));

    const shown = effectiveItemForDisplay(armor, undefined, 'yellow', gameData.battleConfig.itemCondition);
    expect(shown.type === 'armor' ? shown.radiationProtection : undefined).toBe(
      Math.round(base * 1.3),
    );

    const row = addItem(db, armor.id, 1, null, [], true, 'purple');
    equipItem(db, getCharacter(db)!, row.id, gameData);
    expect(getRadiationProtection(db, items, [])).toBe(Math.round(base * 1.5));
    const participant = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      items,
      [],
      gameData.battleConfig,
    ).participants.find((entry) => entry.kind === 'player')!;
    expect(participant.radiationResist).toBe(Math.round(base * 1.5));
  });

  it('keeps faction quest weapon rewards within the quest level band', () => {
    for (const quest of gameData.quests.quests) {
      if (!quest.factionId) continue;
      const questLevel = quest.requirements?.level ?? 1;
      for (const reward of quest.rewards.items ?? []) {
        const item = byId.get(reward.itemId);
        if (item?.type !== 'weapon') continue;
        expect(item.requirements?.level ?? 1, `${quest.id}: ${item.id}`).toBeLessThanOrEqual(
          questLevel + 1,
        );
      }
    }
  });
});
