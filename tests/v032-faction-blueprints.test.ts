// v0.32/v1.51: faction one-use weapon and armor blueprints paid in front tokens.
//
// Every faction weapon and every faction armor piece has a scroll + recipe pair
// sold at the faction base. The purchase needs front tokens (earned by killing
// the faction enemy) and a reputation gate; the scroll is consumed by craft.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { addReputation, setMembership } from '../server/db/faction-repo';
import { addFrontTokens } from '../server/game/entities/faction-front';
import { FACTIONS } from '../server/game/entities/faction';
import { factionRoutes } from '../server/api/faction';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const offers = gameData.factionBlueprints?.offers ?? [];
const items = gameData.items.items;
const byId = new Map(items.map((item) => [item.id, item]));
const recipes = new Map(gameData.recipes.recipes.map((recipe) => [recipe.id, recipe]));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Фронтовик',
    startLocationId: gameData.world.startLocationId,
    items,
    newGame: true,
  });
  addItem(db, 'duffel_bag', 1, 'backpack');
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(factionRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.32 blueprint data', () => {
  it('covers every faction weapon and every faction armor item', () => {
    const covered = new Set(offers.map((offer) => offer.weaponId ?? offer.armorId));
    for (const item of items) {
      if (item.type !== 'weapon' && item.type !== 'armor') continue;
      const factionTag = item.tags.find((tag) => tag.startsWith('faction:'));
      if (!factionTag) continue;
      const faction = factionTag.split(':')[1];
      if (!FACTIONS.some((entry) => entry.id === faction)) continue;
      expect(covered.has(item.id), item.id).toBe(true);
    }
    expect(offers.some((offer) => offer.armorId)).toBe(true);
    expect(offers.length).toBeGreaterThan(200);
  });

  it('pairs every offer with a scroll, a recipe and the matching output', () => {
    for (const offer of offers) {
      expect(offer.tier).toBeGreaterThanOrEqual(1);
      const scroll = byId.get(offer.itemId);
      expect(scroll?.type, offer.itemId).toBe('recipe');
      expect((scroll as { recipeId?: string }).recipeId, offer.itemId).toBe(offer.recipeId);
      const recipe = recipes.get(offer.recipeId);
      const output = outputOf(offer);
      expect(recipe?.output.itemId, offer.recipeId).toBe(output.id);
      expect(['weapon', 'armor'], output.id).toContain(output.type);
      expect((output as { level?: number }).level, output.id).toBe(offer.tier);
      expect(output.tags, output.id).toContain(`faction:${offer.factionId}`);
      expect(recipe?.requirements.level, offer.recipeId).toBe(
        (output as { requirements: { level: number } }).requirements.level,
      );
      expect(scroll?.requirements.level, offer.itemId).toBe(recipe?.requirements.level);
    }
  });

  it('raises the token price and reputation gate with the tier', () => {
    const byTier = new Map<number, { price: number; rep: number }>();
    for (const offer of offers) {
      const seen = byTier.get(offer.tier);
      if (seen) {
        expect(offer.tokenPrice).toBe(seen.price);
        expect(offer.reputation).toBe(seen.rep);
      } else {
        byTier.set(offer.tier, { price: offer.tokenPrice, rep: offer.reputation });
      }
    }
    const tiers = [...byTier.keys()].sort((a, b) => a - b);
    for (let i = 1; i < tiers.length; i += 1) {
      expect(byTier.get(tiers[i])!.price).toBeGreaterThan(byTier.get(tiers[i - 1])!.price);
      expect(byTier.get(tiers[i])!.rep).toBeGreaterThanOrEqual(byTier.get(tiers[i - 1])!.rep);
    }
  });
});

const outputOf = (offer: (typeof offers)[number]) =>
  byId.get(offer.weaponId ?? offer.armorId ?? '')!;

describe('v0.32 blueprint purchase', () => {
  const baseOf = (factionId: string) =>
    FACTIONS.find((faction) => faction.id === factionId)!.baseLocationId;
  const offerFor = (factionId: string, tier: number) =>
    offers.find(
      (offer) => offer.factionId === factionId && offer.tier === tier && offer.weaponId,
    )!;

  it('locks the offer away from the faction base', async () => {
    const offer = offerFor('soviet', 3);
    const res = await app.inject({ method: 'GET', url: '/api/faction' });
    expect(res.statusCode).toBe(200);
    const entry = res
      .json()
      .blueprints.find((row: { itemId: string }) => row.itemId === offer.itemId);
    expect(entry.canBuy).toBe(false);
    expect(entry.reason).toBe('not_at_base');
  });

  it('locks the offer without front tokens and buys it with them', async () => {
    const offer = offerFor('soviet', 3);
    updateCharacter(db, { id: 1, location_id: baseOf('soviet') });
    setMembership(db, 'soviet');
    addReputation(db, 'soviet', offer.reputation);

    const locked = await app.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(locked.statusCode).toBe(400);
    expect(locked.json().error).toBe('front_tokens');

    addFrontTokens(db, 'soviet', offer.tokenPrice + 2);
    const bought = await app.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    expect(bought.json().frontTokens.soviet).toBe(2);
    expect(getInventory(db).some((row) => row.itemId === offer.itemId)).toBe(true);
  });

  it('refuses faction blueprints without membership in that faction', async () => {
    const offer = offerFor('soviet', 3);
    updateCharacter(db, { id: 1, location_id: baseOf('soviet') });
    addReputation(db, 'soviet', offer.reputation);
    addFrontTokens(db, 'soviet', offer.tokenPrice);
    const res = await app.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_member');

    setMembership(db, 'usa');
    const other = await app.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(other.statusCode).toBe(400);
    expect(other.json().error).toBe('not_member');
  });

  it('enforces the reputation gate', async () => {
    const offer = offers.find((entry) => entry.reputation > 0)!;
    updateCharacter(db, { id: 1, location_id: baseOf(offer.factionId) });
    setMembership(db, offer.factionId);
    addFrontTokens(db, offer.factionId, offer.tokenPrice);
    const res = await app.inject({
      method: 'POST',
      url: '/api/faction/blueprints/buy',
      payload: { itemId: offer.itemId },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('reputation');
  });

  it('marks a buyable offer and reports the token balance', async () => {
    const offer = offerFor('usa', 4);
    updateCharacter(db, { id: 1, location_id: baseOf('usa') });
    setMembership(db, 'usa');
    addReputation(db, 'usa', offer.reputation);
    addFrontTokens(db, 'usa', offer.tokenPrice);
    const res = await app.inject({ method: 'GET', url: '/api/faction' });
    const entry = res
      .json()
      .blueprints.find((row: { itemId: string }) => row.itemId === offer.itemId);
    expect(entry.canBuy).toBe(true);
    expect(entry.ownedTokens).toBe(offer.tokenPrice);
    const weapon = outputOf(offer) as {
      requirements: { level: number };
      type: string;
    };
    const recipe = recipes.get(offer.recipeId)!;
    expect(entry.type).toBe('weapon');
    expect(entry.requiredLevel).toBe(weapon.requirements.level);
    expect(entry.requirements).toEqual(weapon.requirements);
    expect(entry.materials).toHaveLength(recipe.inputs.length);
    expect(entry.materials.map((row: { itemId: string; qty: number }) => ({
      itemId: row.itemId,
      qty: row.qty,
    }))).toEqual(recipe.inputs);
    expect(entry.materials.every((row: { nameKey: string }) => Boolean(row.nameKey))).toBe(true);
  });
});
