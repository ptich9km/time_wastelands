// v0.5: faction reputation, repeatable road contracts and shop unlocks.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getInventory } from '../server/db/inventory-repo';
import { buyItem, prepareShopStock } from '../server/game/economy/shop';
import { getShop, } from '../server/db/shop-repo';
import { addReputation, getReputation, setReputation } from '../server/db/faction-repo';
import { displayStandingFromProgress, STANDING_MAX } from '../server/game/entities/standing';
import {
  FACTIONS,
  getFactionStates,
  getPatrolMob,
  recordFactionAttack,
  rollRoadEncounter,
} from '../server/game/entities/faction';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { shopRoutes } from '../server/api/shop';
import { factionRoutes } from '../server/api/faction';
import { getActiveBattleForCharacter } from '../server/db/battle-repo';
import { insertLot } from '../server/db/shop-lot-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, money: 50000 });
});

afterEach(() => {
  db.close();
});

function state(id: string) {
  return getFactionStates(db).find((faction) => faction.id === id)!;
}

describe('v0.5 factions', () => {
  it('starts with exactly one free Soviet weapon and a 0/3 contract', () => {
    const free = gameData.items.items.filter(
      (item) =>
        item.type === 'weapon' &&
        item.tags.includes('faction:soviet') &&
        item.factionRep === 0,
    );
    expect(free.map((item) => item.id)).toEqual(['nagant_1895']);

    const soviets = state('soviet');
    expect(soviets.reputation).toBe(0);
    expect(soviets.contract!.targetFactionId).toBe('usa');
    expect(soviets.contract!.progress).toBe(0);
    expect(soviets.contract!.count).toBe(3);
  });

  it('caps standing at 40 and floors it at -100 through the X4 curve', () => {
    expect(STANDING_MAX).toBe(40);
    setReputation(db, 'soviet', 250);
    expect(state('soviet').reputation).toBe(40);
    addReputation(db, 'soviet', -500);
    expect(state('soviet').reputation).toBe(-100);

    setReputation(db, 'soviet', 0);
    addReputation(db, 'soviet', 250);
    expect(state('soviet').reputation).toBeGreaterThan(10);
    expect(state('soviet').reputation).toBeLessThan(40);
    addReputation(db, 'soviet', 100000);
    expect(state('soviet').reputation).toBe(40);
  });

  it('loses reputation with the victim and advances the enemy contract', () => {
    recordFactionAttack(db, 'usa');
    expect(state('usa').reputation).toBe(-15);
    expect(state('soviet').contract!.progress).toBe(1);

    recordFactionAttack(db, 'soviet');
    expect(state('soviet').reputation).toBe(-15);
    expect(state('usa').contract!.progress).toBe(1);
  });

  it('pays the contract reward and resets after three attacks', () => {
    recordFactionAttack(db, 'usa');
    recordFactionAttack(db, 'usa');
    recordFactionAttack(db, 'usa');
    const soviets = state('soviet');
    expect(soviets.reputation).toBe(displayStandingFromProgress(20, 'soviet'));
    expect(soviets.contract!.progress).toBe(0);
    expect(soviets.contract!.completed).toBe(1);
    expect(state('usa').reputation).toBe(-45);
  });

  it('blocks buying a locked weapon lot until the reputation threshold', () => {
    // v0.28: ppsh41 (tier 3 SMG) unlocks at character level 7.
    updateCharacter(db, { id: 1, level: 7, str: 6, money: 10000 });
    const shop = getShop(gameData, 'soviet_base_shop')!;
    prepareShopStock(db, gameData, shop);
    // v1.51: gear reaches the counter as a player/bot lot; the faction rep gate
    // still applies to any faction weapon bought from the shelf.
    insertLot(db, {
      shopId: shop.id,
      itemId: 'ppsh41',
      sellerId: 2,
      sellerName: 'Тестер',
      qty: 1,
      price: 100,
    });
    expect(buyItem(db, gameData, 'soviet_base_shop', 'ppsh41')).toEqual({
      ok: false,
      error: 'reputation_not_met',
    });
    const metal = buyItem(db, gameData, 'soviet_base_shop', 'scrap_metal');
    expect(metal.ok).toBe(true);

    addReputation(db, 'soviet', 20);
    expect(getReputation(db, 'soviet')).toBeGreaterThanOrEqual(9);
    const ppsh = buyItem(db, gameData, 'soviet_base_shop', 'ppsh41');
    expect(ppsh.ok).toBe(true);
    expect(getInventory(db).some((row) => row.itemId === 'ppsh41')).toBe(true);
  });

  it('serves unlocked flags and faction state from the shop API', async () => {
    const shop = getShop(gameData, 'soviet_base_shop')!;
    prepareShopStock(db, gameData, shop);
    insertLot(db, {
      shopId: shop.id,
      itemId: 'ppsh41',
      sellerId: 2,
      sellerName: 'Тестер',
      qty: 1,
      price: 100,
    });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(shopRoutes);
    updateCharacter(db, { id: 1, location_id: 'soviet_base' });
    const before = await app.inject({ method: 'GET', url: '/api/shop/soviet_base_shop' });
    expect(before.statusCode).toBe(200);
    const shopBefore = before.json().shop;
    expect(shopBefore.items.find((i: { itemId: string }) => i.itemId === 'scrap_metal').unlocked)
      .toBe(true);
    expect(shopBefore.items.find((i: { itemId: string }) => i.itemId === 'ppsh41').unlocked)
      .toBe(false);
    expect(shopBefore.factions.find((f: { id: string }) => f.id === 'soviet').reputation)
      .toBe(0);

    addReputation(db, 'soviet', 20);
    const after = await app.inject({ method: 'GET', url: '/api/shop/soviet_base_shop' });
    const shopAfter = after.json().shop;
    expect(shopAfter.items.find((i: { itemId: string }) => i.itemId === 'ppsh41').unlocked)
      .toBe(true);
    expect(shopAfter.factions.find((f: { id: string }) => f.id === 'soviet').reputation)
      .toBe(displayStandingFromProgress(20, 'soviet'));
    await app.close();
  });

  it('starts a patrol battle on attack and defers reputation to victory', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(factionRoutes);

    const res = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      payload: { npcId: 'soviet_patrol' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.battleId).toEqual(expect.any(String));
    expect(getActiveBattleForCharacter(db)?.id).toBe(body.battleId);
    // Reputation and contracts are settled by sync only after a won fight.
    expect(state('usa').contract!.progress).toBe(0);
    const battle = getActiveBattleForCharacter(db)!;
    expect(battle.context.factionVictimId).toBe('soviet');
    expect(battle.participants.some((p) => p.refId === 'soviet_patrol')).toBe(true);
    expect(getPatrolMob('soviet_patrol')).not.toBeNull();

    const again = await app.inject({
      method: 'POST',
      url: '/api/faction/attack',
      payload: { npcId: 'soviet_patrol' },
    });
    expect(again.statusCode).toBe(409);
    await app.close();
  });

  it('keeps the two alliance pairs in the faction table', () => {
    const ally = new Map(FACTIONS.map((faction) => [faction.id, faction.allyId]));
    expect(ally.get('soviet')).toBe('china');
    expect(ally.get('china')).toBe('soviet');
    expect(ally.get('usa')).toBe('europe');
    expect(ally.get('europe')).toBe('usa');
  });

  it('rolls a road patrol only on the encounter chance', () => {
    expect(rollRoadEncounter(() => 0.99)).toBeNull();
    const values = [0.1, 0.3];
    let index = 0;
    const encounter = rollRoadEncounter(() => values[index++] ?? 0.99);
    expect(encounter).not.toBeNull();
    expect(encounter!.factionId).toBe('usa');
    expect(encounter!.npcId).toBe('usa_patrol');
  });

  it('v1.51: faction base shops sell starter weapon blueprints, not ready guns', () => {
    for (const faction of FACTIONS) {
      const shop = gameData.shops.shops.find((entry) => entry.id === faction.shopId);
      expect(shop, faction.id).toBeDefined();
      expect(
        shop!.stock.some((entry) => entry.itemId === faction.starterWeaponId),
        faction.id,
      ).toBe(false);
      const offer = (gameData.factionBlueprints?.offers ?? []).find(
        (entry) => entry.weaponId === faction.starterWeaponId,
      );
      expect(offer, faction.id).toBeDefined();
      expect(offer!.factionId).toBe(faction.id);
    }
  });

  it('ships one free default pistol for each new faction', () => {
    const expected = {
      m1911a1: 'usa',
      luger_p08: 'europe',
      type54: 'china',
    };
    for (const [id, faction] of Object.entries(expected)) {
      const item = gameData.items.items.find((entry) => entry.id === id);
      expect(item, id).toBeDefined();
      expect(item!.tags, id).toContain(`faction:${faction}`);
      expect(item!.type === 'weapon' && item!.factionRep, id).toBe(0);
      expect(item!.iconImage, id).toBe(`/assets/icons/equipment/${id}.png`);
    }
  });
});
