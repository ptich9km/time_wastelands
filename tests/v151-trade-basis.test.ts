// v1.51: the trade basis and the four one-use recipe networks.
//
//  * NPC shops sell basic resources/ingredients only; quantity scales with city
//    prosperity, while crafted gear arrives as persistent lots.
//  * Library: one-use blueprints for character-level 1-6 weapons and armor.
//  * Faction bases: faction weapons and faction armor for reputation + front
//    tokens.
//  * Enlistment offices: rotating item/weapon blueprints for operation tokens +
//    army tags, plus ready medkits, ammo, stimulants and AP/incendiary rounds.
//  * Integral Institute: laser/plasma/Gauss blueprints for circle reputation +
//    circle tokens earned from circle contracts.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { setReputation } from '../server/db/faction-repo';
import { addFrontTokens, getFrontTokens } from '../server/game/entities/faction-front';
import { libraryRoutes } from '../server/api/library';
import { isLabWeapon } from '../server/game/entities/lab-blueprints';
import { officeBlueprintPool } from '../server/game/entities/office-blueprints';
import { acceptContract, claimContract } from '../server/game/economy/contracts';
import { setContractProgress } from '../server/db/contract-repo';
import { setMembership } from '../server/db/faction-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const recipes = gameData.recipes.recipes;
const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
const scrolls = items.filter((item) => item.type === 'recipe');
const scrollByRecipe = new Map(
  scrolls.map((scroll) => [(scroll as { recipeId?: string }).recipeId ?? '', scroll]),
);

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Библиотекарь',
    startLocationId: 'zarya',
    items,
    newGame: true,
  });
  const bag = addItem(db, 'duffel_bag', 1, null, [], true);
  equipItem(db, getCharacter(db)!, bag.id, gameData);
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(libraryRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

const gateOf = (itemId: string) =>
  (byId.get(itemId)?.requirements as { level?: number } | undefined)?.level ?? 1;

describe('v1.51 data contracts', () => {
  it('sells basic resources/ingredients only in every NPC shop', () => {
    for (const shop of gameData.shops.shops) {
      for (const entry of shop.stock) {
        const item = byId.get(entry.itemId)!;
        const tags = item.tags ?? [];
        const allowed =
          tags.includes('resource') ||
          tags.includes('ingredient') ||
          ['chemicals', 'electronics', 'energy_cell', 'rare_crystal'].includes(item.id);
        expect(allowed, `${shop.id}: ${item.id}`).toBe(true);
      }
    }
  });

  it('the library covers every non-faction, non-lab 1-6 weapon and armor recipe', () => {
    const offers = gameData.libraryBlueprints?.offers ?? [];
    expect(offers.length).toBeGreaterThan(60);
    const covered = new Set<string>();
    for (const offer of offers) {
      covered.add(offer.outputId);
      const output = byId.get(offer.outputId)!;
      const scroll = byId.get(offer.itemId)!;
      expect(scroll.type, offer.itemId).toBe('recipe');
      expect((scroll as { recipeId?: string }).recipeId, offer.itemId).toBe(offer.recipeId);
      expect((scroll.tags ?? []).includes('library'), offer.itemId).toBe(true);
      expect(recipeById.get(offer.recipeId)?.output.itemId, offer.recipeId).toBe(offer.outputId);
      expect(['weapon', 'armor']).toContain(output.type);
      expect(gateOf(offer.outputId), offer.outputId).toBeLessThanOrEqual(6);
      expect(output.tags.some((tag) => tag.startsWith('faction:')), offer.outputId).toBe(false);
      expect(isLabWeapon(output), offer.outputId).toBe(false);
      expect(offer.tier).toBe((output as { level?: number }).level);
      expect(offer.price).toBeGreaterThan(0);
    }
    for (const item of items) {
      if (item.type !== 'weapon' && item.type !== 'armor') continue;
      if (item.tags.some((tag) => tag.startsWith('faction:'))) continue;
      if (item.type === 'weapon' && isLabWeapon(item)) continue;
      if (gateOf(item.id) > 6) continue;
      expect(covered.has(item.id), item.id).toBe(true);
    }
  });

  it('faction bases cover every faction weapon and faction armor with one-use blueprints', () => {
    const offers = gameData.factionBlueprints?.offers ?? [];
    const covered = new Set(
      offers.map((offer) => offer.weaponId ?? offer.armorId ?? ''),
    );
    const factionArmor = items.filter(
      (item) => item.type === 'armor' && item.tags.some((tag) => tag.startsWith('faction:')),
    );
    expect(factionArmor.length).toBeGreaterThanOrEqual(60);
    for (const item of items) {
      if (item.type !== 'weapon' && item.type !== 'armor') continue;
      if (!item.tags.some((tag) => tag.startsWith('faction:'))) continue;
      expect(covered.has(item.id), item.id).toBe(true);
    }
    for (const offer of offers) {
      const output = byId.get(offer.weaponId ?? offer.armorId ?? '')!;
      expect(output.tags).toContain(`faction:${offer.factionId}`);
      expect(offer.tokenPrice).toBeGreaterThan(0);
      expect(offer.reputation).toBeGreaterThanOrEqual(0);
    }
    // Faction armor sets carry the faction block and a one-use scroll per part.
    const factionSets = (gameData.armorSets?.sets ?? []).filter((set) => set.faction);
    expect(factionSets).toHaveLength(12);
    for (const set of factionSets) {
      expect(set.items).toHaveLength(5);
      for (const itemId of set.items) {
        const recipeId = `craft_${itemId}`;
        expect(scrollByRecipe.has(recipeId), recipeId).toBe(true);
      }
    }
  });

  it('the office rotation excludes library, faction and lab scrolls and stays non-empty', () => {
    const libraryIds = new Set((gameData.libraryBlueprints?.offers ?? []).map((offer) => offer.itemId));
    const factionIds = new Set((gameData.factionBlueprints?.offers ?? []).map((offer) => offer.itemId));
    const labIds = new Set((gameData.labBlueprints?.offers ?? []).map((offer) => offer.itemId));
    const pool = officeBlueprintPool(gameData);
    expect(pool.length).toBeGreaterThan(100);
    for (const id of pool) {
      expect(libraryIds.has(id), id).toBe(false);
      expect(factionIds.has(id), id).toBe(false);
      expect(labIds.has(id), id).toBe(false);
    }
    // Backpacks and high-tier generic gear are office blueprints.
    expect(pool).toContain('recipe_tactical_backpack');
    expect(pool).toContain('recipe_sawnoff');
  });

  it('the enlistment office store sells medicine, ammo, stimulants and AP/incendiary rounds', () => {
    const offers = gameData.missionStore?.offers ?? [];
    const ids = new Set(offers.map((offer) => offer.itemId));
    for (const id of [
      'medkit',
      'big_medkit',
      'ammo_light',
      'ammo_medium',
      'ammo_heavy',
      'ammo_ap',
      'ammo_incendiary',
      'ammo_rail',
      'stimulant',
      'stimpack',
      'super_stimpack',
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
    for (const offer of offers) {
      const item = byId.get(offer.itemId)!;
      expect(['consumable', 'ammo'], offer.itemId).toContain(item.type);
    }
    const incendiary = byId.get('ammo_incendiary')!;
    expect(incendiary.type === 'ammo' && incendiary.tags?.includes('incendiary')).toBe(true);
  });

  it('the Institute prices its blueprints in circle tokens + reputation, not money', () => {
    for (const offer of gameData.labBlueprints?.offers ?? []) {
      expect(offer.tokenPrice).toBeGreaterThan(0);
      expect(offer.reputation).toBeGreaterThan(0);
      expect('priceMoney' in offer).toBe(false);
    }
  });

  it('training no longer teaches weapon/armor/backpack recipes permanently', () => {
    for (const offer of gameData.training?.offers ?? []) {
      const recipe = recipeById.get(offer.recipeId);
      const output = recipe ? byId.get(recipe.output.itemId) : undefined;
      if (!output) continue;
      expect(['weapon', 'armor', 'backpack'], offer.recipeId).not.toContain(output.type);
    }
  });
});

describe('v1.51 library API', () => {
  const offer = gameData.libraryBlueprints!.offers.find(
    (entry) => entry.outputId === 'scarecrow_coat',
  )!;

  it('lists the catalog and buys a scroll for army tags in a city', async () => {
    const listed = await app.inject({ method: 'GET', url: '/api/library' });
    expect(listed.statusCode).toBe(200);
    const rows = listed.json().blueprints as Array<{ itemId: string; canBuy: boolean; reason?: string; price: number }>;
    const row = rows.find((entry) => entry.itemId === offer.itemId)!;
    expect(row.price).toBe(offer.price);
    expect(row.reason).toBe('not_enough_money');
    expect(row.canBuy).toBe(false);

    const poor = await app.inject({
      method: 'POST',
      url: '/api/library/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(poor.statusCode).toBe(400);
    expect(poor.json().error).toBe('not_enough_money');

    updateCharacter(db, { id: 1, money: offer.price + 25 });
    const bought = await app.inject({
      method: 'POST',
      url: '/api/library/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    expect(bought.json().money).toBe(25);
    expect(getInventory(db).some((entry) => entry.itemId === offer.itemId)).toBe(true);
  });

  it('requires standing in a city and rejects unknown scrolls', async () => {
    updateCharacter(db, { id: 1, money: 1000, location_id: 'ash_road' });
    const away = await app.inject({
      method: 'POST',
      url: '/api/library/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(away.statusCode).toBe(400);
    expect(away.json().error).toBe('not_in_city');
    const missing = await app.inject({
      method: 'POST',
      url: '/api/library/blueprints/buy',
      payload: { itemId: 'recipe_unknown' },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toBe('not_found');
  });
});

describe('v1.51 circle tokens and armory rules', () => {
  it('a circle contract pays circle tokens spent at the Institute', () => {
    const contract = gameData.contracts!.contracts.find(
      (entry) => entry.id === 'guild_stalker_pine_scouts',
    )!;
    updateCharacter(db, {
      id: 1,
      money: 0,
      level: 10,
      location_id: contract.locationId,
    });
    // Guild membership is required for circle contracts.
    db.prepare(
      'INSERT OR IGNORE INTO character_guild_memberships (character_id, guild_id, joined_at) VALUES (1, ?, ?)',
    ).run(contract.factionId!, new Date().toISOString());
    const accepted = acceptContract(db, getCharacter(db)!, contract, items, Date.now(), {
      professionRanks: gameData.professionRanks.ranks,
      world: gameData.world,
    });
    expect(accepted, JSON.stringify(accepted)).toMatchObject({ ok: true });
    if (!accepted.ok) return;
    // Fill any delivery cargo instantly to test the payout hook.
    setContractProgress(db, contract.id, contract.qty);
    const claimLocation = contract.destinationId ?? contract.locationId;
    updateCharacter(db, { id: 1, location_id: claimLocation });
    const claimed = claimContract(db, contract, {
      items,
      world: gameData.world,
      professionRanks: gameData.professionRanks.ranks,
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.rewards?.guildTokens ?? 0).toBeGreaterThan(0);
    expect(getFrontTokens(db)[contract.factionId!]).toBeGreaterThan(0);
  });

  it('faction armor is bought as a one-use blueprint at the base for tokens', async () => {
    const offer = gameData.factionBlueprints!.offers.find(
      (entry) => entry.armorId === 'faction_soviet_light_head',
    )!;
    setMembership(db, 'soviet');
    setReputation(db, 'soviet', offer.reputation);
    addFrontTokens(db, 'soviet', 50);
    const { factionRoutes } = await import('../server/api/faction');
    const factionApp = Fastify();
    factionApp.decorate('db', db);
    factionApp.decorate('gameData', gameData);
    await factionApp.register(factionRoutes);
    updateCharacter(db, { id: 1, location_id: 'soviet_base' });
    const res = await factionApp.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(getInventory(db).some((entry) => entry.itemId === offer.itemId)).toBe(true);
    expect(getFrontTokens(db).soviet).toBe(50 - offer.tokenPrice);
    await factionApp.close();
  });
});
