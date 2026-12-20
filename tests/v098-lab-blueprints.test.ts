// v0.98/v1.51: Integral research institute — all energy, plasma and Gauss
// weapons are sold only as one-use blueprints in the shop department. Price is
// circle reputation + circle tokens earned through circle contracts.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem, getInventory } from '../server/db/inventory-repo';
import { setReputation } from '../server/db/faction-repo';
import { addFrontTokens, getFrontTokens } from '../server/game/entities/faction-front';
import { GUILD_IDS } from '../server/game/entities/faction';
import { labRoutes } from '../server/api/lab';
import { labBlueprintItemIds, isLabWeapon } from '../server/game/entities/lab-blueprints';
import { officeBlueprintPool, ensureOfficeBlueprints } from '../server/game/entities/office-blueprints';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const offers = gameData.labBlueprints?.offers ?? [];
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const recipes = new Map(gameData.recipes.recipes.map((recipe) => [recipe.id, recipe]));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Лаборант',
    startLocationId: gameData.world.startLocationId,
    items,
    newGame: true,
  });
  const bag = addItem(db, 'duffel_bag', 1, null, [], true);
  equipItem(db, getCharacter(db)!, bag.id, gameData);
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(labRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.98 lab blueprint data', () => {
  it('covers every energy/plasma/Gauss weapon with one lab offer', () => {
    const labWeapons = items.filter((item) => isLabWeapon(item));
    expect(labWeapons).toHaveLength(13);
    expect(offers).toHaveLength(labWeapons.length);
    const covered = new Set(offers.map((offer) => offer.weaponId));
    for (const weapon of labWeapons) {
      expect(covered.has(weapon.id), weapon.id).toBe(true);
    }
  });

  it('pairs each offer with a notebook scroll, recipe, gate and guild', () => {
    for (const offer of offers) {
      const weapon = byId.get(offer.weaponId)!;
      const scroll = byId.get(offer.itemId);
      const recipe = recipes.get(offer.recipeId);
      expect(scroll?.type, offer.itemId).toBe('recipe');
      expect((scroll as { recipeId?: string }).recipeId, offer.itemId).toBe(offer.recipeId);
      expect((scroll as { tags?: string[] }).tags, offer.itemId).toContain('lab');
      expect(recipe?.output.itemId, offer.recipeId).toBe(offer.weaponId);
      expect(recipe?.requirements.level, offer.recipeId).toBe(weapon.requirements?.level);
      expect(scroll?.requirements?.level, offer.itemId).toBe(weapon.requirements?.level);
      expect((weapon as { level?: number }).level, offer.weaponId).toBe(offer.tier);
      expect(GUILD_IDS, offer.itemId).toContain(offer.guildId);
      expect(offer.reputation, offer.itemId).toBeGreaterThan(0);
      expect(offer.tokenPrice, offer.itemId).toBeGreaterThan(0);
      expect(['energy', 'plasma', 'gauss']).toContain(offer.series);
    }
  });

  it('removes lab weapons from shops, training, office rotation and mob loot', () => {
    const labIds = new Set(offers.map((offer) => offer.weaponId));
    const labScrolls = labBlueprintItemIds(gameData);
    const labRecipes = new Set(offers.map((offer) => offer.recipeId));
    for (const shop of gameData.shops.shops) {
      for (const entry of shop.stock) {
        expect(labIds.has(entry.itemId), `${shop.id}/${entry.itemId}`).toBe(false);
      }
    }
    for (const offer of gameData.training?.offers ?? []) {
      expect(labRecipes.has(offer.recipeId), offer.recipeId).toBe(false);
    }
    const officePool = officeBlueprintPool(gameData);
    for (const id of officePool) {
      expect(labScrolls.has(id), id).toBe(false);
      expect(byId.get(id)?.tags ?? [], id).not.toContain('lab');
    }
    for (const mob of gameData.mobs.mobs) {
      for (const entry of [...mob.loot.guaranteed, ...mob.loot.rare]) {
        expect(labIds.has(entry.itemId), `${mob.id}/${entry.itemId}`).toBe(false);
      }
    }
  });

  it('drops stale lab rows from existing office blueprint batches', () => {
    const now = 1_000_000;
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + 3600_000).toISOString();
    db.prepare(
      `INSERT INTO office_blueprints
         (office_location_id, item_id, price_money, price_tokens, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run('pepel', 'recipe_plasma_cannon', 100, 4, createdAt, expiresAt);
    const next = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now,
      rng: () => 0.1,
    });
    expect(next.every((offer) => offer.itemId !== 'recipe_plasma_cannon')).toBe(true);
    const row = db
      .prepare('SELECT COUNT(*) AS n FROM office_blueprints WHERE item_id = ?')
      .get('recipe_plasma_cannon') as { n: number };
    expect(row.n).toBe(0);
  });
});

describe('v0.98 lab blueprint API', () => {
  it('requires circle reputation and circle tokens and grants the scroll', async () => {
    const offer = offers.find((entry) => entry.weaponId === 'gauss_scout')!;
    const list = await app.inject({ method: 'GET', url: '/api/lab' });
    expect(list.statusCode).toBe(200);
    expect(list.json().blueprints).toHaveLength(offers.length);
    expect(list.json().guilds.every((guild: { kind: string }) => guild.kind === 'guild')).toBe(true);

    updateCharacter(db, { id: 1, money: 100_000 });
    const noRep = await app.inject({ method: 'GET', url: '/api/lab' });
    const lockedName = noRep
      .json()
      .blueprints.find((row: { itemId: string }) => row.itemId === offer.itemId);
    expect(lockedName.canBuy).toBe(false);
    expect(lockedName.reason).toBe('reputation');
    expect(lockedName.tokenPrice).toBe(offer.tokenPrice);
    expect(lockedName.materials.length).toBeGreaterThan(0);

    const buyNoRep = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(buyNoRep.statusCode).toBe(400);
    expect(buyNoRep.json().error).toBe('reputation');

    setReputation(db, offer.guildId, offer.reputation);
    updateCharacter(db, { id: 1, money: 0 });
    addFrontTokens(db, offer.guildId, offer.tokenPrice - 1);
    const poor = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(poor.statusCode).toBe(400);
    expect(poor.json().error).toBe('not_enough_tokens');

    addFrontTokens(db, offer.guildId, 1);
    const bought = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    expect(bought.json().tokens[offer.guildId]).toBe(0);
    expect(getFrontTokens(db)[offer.guildId] ?? 0).toBe(0);
    expect(getInventory(db).some((row) => row.itemId === offer.itemId)).toBe(true);
    const updated = bought
      .json()
      .blueprints.find((row: { itemId: string }) => row.itemId === offer.itemId);
    expect(updated.canBuy).toBe(false);
    expect(updated.reason).toBe('not_enough_tokens');

    const missing = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: 'recipe_unknown' },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toBe('not_found');
  });

  it('requires the character to stand in a city', async () => {
    const offer = offers.find((entry) => entry.weaponId === 'gauss_scout')!;
    setReputation(db, offer.guildId, offer.reputation);
    addFrontTokens(db, offer.guildId, offer.tokenPrice);
    updateCharacter(db, { id: 1, money: 0 });
    const road = gameData.world.locations.find((entry) => entry.type !== 'city')!;
    updateCharacter(db, { id: 1, location_id: road.id });

    const list = await app.inject({ method: 'GET', url: '/api/lab' });
    const locked = list
      .json()
      .blueprints.find((row: { itemId: string }) => row.itemId === offer.itemId);
    expect(locked.canBuy).toBe(false);
    expect(locked.reason).toBe('not_in_city');

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(blocked.statusCode).toBe(400);
    expect(blocked.json().error).toBe('not_in_city');
    expect(getInventory(db).some((row) => row.itemId === offer.itemId)).toBe(false);

    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const bought = await app.inject({
      method: 'POST',
      url: '/api/lab/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
  });
});
