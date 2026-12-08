// v0.3: recipe learning from a trainer and real-time craft jobs.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { getActiveCraftJob, getKnownRecipeIds, insertKnownRecipe } from '../server/db/craft-repo';
import {
  canCraft,
  claimCraft,
  craft,
  ensureStarterRecipes,
  getRecipe,
  learnRecipe,
} from '../server/game/entities/craft';
import { craftRoutes } from '../server/api/craft';
import { npcRoutes } from '../server/api/npc';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
const RECIPES = gameData.recipes.recipes;
const AMOUNT_MS = 30_000;
const JOB_RECIPE = 'craft_spore_antidote';

setI18n(loadI18n(DATA_DIR));

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Крафтер',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  updateCharacter(db, { id: 1, level: 2, money: 1000 });
  return db;
}

function countItem(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

function ammo() {
  return getRecipe('craft_ammo_light', RECIPES)!;
}

describe('recipes_known: starter set', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  // v0.26: a new character starts with NO recipes. Everything comes from the
  // workshop training tab or from quest rewards, so the starter seed is a
  // no-op that only keeps the meta marker for older saves.
  it('grants nothing to a new character and is idempotent', () => {
    ensureStarterRecipes(db, RECIPES);
    expect([...getKnownRecipeIds(db)]).toEqual([]);

    ensureStarterRecipes(db, RECIPES);
    expect([...getKnownRecipeIds(db)]).toEqual([]);

    const noStarterFlags = RECIPES.filter((recipe) => recipe.starter);
    expect(noStarterFlags).toEqual([]);
  });

  it('keeps a recipe learned before the starter flags were removed', () => {
    insertKnownRecipe(db, 'craft_medkit');
    ensureStarterRecipes(db, RECIPES);
    expect(getKnownRecipeIds(db).has('craft_medkit')).toBe(true);
    expect(getKnownRecipeIds(db).has('craft_ammo_light')).toBe(false);
  });

  it('canCraft rejects an unknown recipe before ingredients', () => {
    ensureStarterRecipes(db, RECIPES);
    const character = getCharacter(db)!;
    // Flare ammo is level 2 and the character is level 2, but not learned yet.
    const flare = getRecipe('craft_ammo_flare', RECIPES)!;
    expect(canCraft(db, character, flare, getInventory(db), gameData.world)).toEqual({
      ok: false,
      error: 'not_known',
    });
  });
});

describe('learnRecipe', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('deducts the trainer price and marks the recipe known', () => {
    const result = learnRecipe(db, getCharacter(db)!, ammo(), 25);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.character.money).toBe(975);
      expect(result.recipeId).toBe('craft_ammo_light');
    }
    expect(getKnownRecipeIds(db).has('craft_ammo_light')).toBe(true);
  });

  it('rejects already known, too expensive and level-locked recipes', () => {
    const character = getCharacter(db)!;
    expect(learnRecipe(db, character, ammo(), 25).ok).toBe(true);
    expect(learnRecipe(db, getCharacter(db)!, ammo(), 25)).toEqual({
      ok: false,
      error: 'already_known',
    });

    const rifle = getRecipe('craft_assault_rifle', RECIPES)!;
    expect(learnRecipe(db, getCharacter(db)!, rifle, 800)).toEqual({
      ok: false,
      error: 'level',
    });

    const energy = getRecipe('craft_energy_cell', RECIPES)!;
    updateCharacter(db, { id: 1, level: 3, money: 100 });
    expect(learnRecipe(db, getCharacter(db)!, energy, 9999)).toEqual({
      ok: false,
      error: 'not_enough_money',
    });
  });
});

describe('real-time craft jobs', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('consumes inputs, creates one job and gives the output only on claim', () => {
    ensureStarterRecipes(db, RECIPES);
    insertKnownRecipe(db, JOB_RECIPE);
    addItem(db, 'spore_sample', 2);
    addItem(db, 'chemicals', 1);
    const before = countItem(db, 'spore_antidote');
    const now = 1_000_000;

    const started = craft(db, getCharacter(db)!, JOB_RECIPE, RECIPES, {
      world: gameData.world,
      now,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.mode).toBe('job');
    if (started.mode !== 'job') return;
    expect(started.job.recipeId).toBe(JOB_RECIPE);
    expect(started.job.remainingMs).toBe(AMOUNT_MS);
    expect(started.job.ready).toBe(false);

    expect(countItem(db, 'spore_sample')).toBe(0);
    expect(countItem(db, 'chemicals')).toBe(0);
    expect(countItem(db, 'spore_antidote')).toBe(before);
    expect(getActiveCraftJob(db)?.id).toBe(started.job.id);

    const early = claimCraft(db, RECIPES, now + AMOUNT_MS - 1);
    expect(early).toEqual({ ok: false, error: 'not_ready', remainingMs: 1 });

    const claimed = claimCraft(db, RECIPES, now + AMOUNT_MS);
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.output).toEqual({ itemId: 'spore_antidote', qty: 1 });
      expect(claimed.jobId).toBe(started.job.id);
    }
    expect(countItem(db, 'spore_antidote')).toBe(before + 1);
    expect(getActiveCraftJob(db)).toBeNull();
  });

  it('blocks a second job until the first is claimed', () => {
    ensureStarterRecipes(db, RECIPES);
    insertKnownRecipe(db, JOB_RECIPE);
    addItem(db, 'spore_sample', 4);
    addItem(db, 'chemicals', 2);

    expect(
      craft(db, getCharacter(db)!, JOB_RECIPE, RECIPES, {
        world: gameData.world,
        now: 1_000_000,
      }).ok,
    ).toBe(true);

    const second = craft(db, getCharacter(db)!, JOB_RECIPE, RECIPES, {
      world: gameData.world,
      now: 1_000_001,
    });
    expect(second).toEqual({ ok: false, error: 'job_in_progress' });
    // Inputs for the rejected second job are untouched.
    expect(countItem(db, 'spore_sample')).toBe(2);
    expect(countItem(db, 'chemicals')).toBe(1);
  });
});

describe('craft and trainer REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(craftRoutes);
    await app.register(npcRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/craft lists only learned recipes and the active job', async () => {
    insertKnownRecipe(db, JOB_RECIPE);
    insertKnownRecipe(db, 'craft_medkit');
    addItem(db, 'spore_sample', 2);
    addItem(db, 'chemicals', 1);

    const before = await app.inject({ method: 'GET', url: '/api/craft' });
    expect(before.statusCode).toBe(200);
    const beforeBody = before.json();
    const ids = beforeBody.recipes.map((r: { recipeId: string }) => r.recipeId);
    expect(ids).toContain('craft_medkit');
    expect(ids).toContain(JOB_RECIPE);
    expect(ids).not.toContain('craft_assault_rifle');
    expect(beforeBody.activeJob).toBeNull();

    const started = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: JOB_RECIPE },
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().mode).toBe('job');

    const after = await app.inject({ method: 'GET', url: '/api/craft' });
    const afterBody = after.json();
    expect(afterBody.activeJob.recipeId).toBe(JOB_RECIPE);
    expect(afterBody.activeJob.ready).toBe(false);
    expect(
      afterBody.recipes.find((r: { recipeId: string }) => r.recipeId === 'craft_medkit').error,
    ).toBe('job_in_progress');
  });

  it('POST /api/craft/claim rejects early and succeeds once finished', async () => {
    insertKnownRecipe(db, JOB_RECIPE);
    addItem(db, 'spore_sample', 2);
    addItem(db, 'chemicals', 1);
    const started = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: JOB_RECIPE },
    });
    expect(started.statusCode).toBe(200);

    const early = await app.inject({ method: 'POST', url: '/api/craft/claim' });
    expect(early.statusCode).toBe(400);
    expect(early.json().error).toBe('not_ready');

    db.prepare(
      `UPDATE craft_jobs SET finishes_at = ?
       WHERE character_id = 1 AND claimed_at IS NULL`,
    ).run(new Date(Date.now() - 1000).toISOString());

    const claimed = await app.inject({ method: 'POST', url: '/api/craft/claim' });
    expect(claimed.statusCode).toBe(200);
    expect(claimed.json().output).toEqual({ itemId: 'spore_antidote', qty: 1 });
    expect(countItem(db, 'spore_antidote')).toBeGreaterThanOrEqual(1);
  });

  // v0.26: recipe learning moved from the NPC dialog to the workshop.
  it('GET /api/craft lists the workshop training catalog and POST /api/craft/train buys a recipe', async () => {
    insertKnownRecipe(db, 'craft_medkit');
    insertKnownRecipe(db, 'craft_spore_antidote');

    const list = await app.inject({ method: 'GET', url: '/api/craft' });
    expect(list.statusCode).toBe(200);
    const training = list.json().training;
    // v0.26 shipped 71 offers; v0.27 added the seven backpack recipes.
    expect(training).toHaveLength(78);
    const ammoEntry = training.find(
      (entry: { recipeId: string }) => entry.recipeId === 'craft_ammo_light',
    );
    expect(ammoEntry).toMatchObject({ price: 25, known: false, canBuy: true });
    const freeWeapon = training.find(
      (entry: { recipeId: string }) => entry.recipeId === 'craft_bone_pistol',
    );
    expect(freeWeapon).toMatchObject({ price: 0, canBuy: true });
    const rifleEntry = training.find(
      (entry: { recipeId: string }) => entry.recipeId === 'craft_assault_rifle',
    );
    expect(rifleEntry.error).toBe('level');
    const knownEntryRow = training.find(
      (entry: { recipeId: string }) => entry.recipeId === 'craft_spore_antidote',
    );
    expect(knownEntryRow).toMatchObject({
      known: true,
      canBuy: false,
      error: 'already_known',
    });

    const bought = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_ammo_light' },
    });
    expect(bought.statusCode).toBe(200);
    expect(bought.json().character.money).toBe(975);
    expect(bought.json().knownRecipeIds).toContain('craft_ammo_light');

    const after = await app.inject({ method: 'GET', url: '/api/craft' });
    const knownEntry = after
      .json()
      .training.find(
        (entry: { recipeId: string }) => entry.recipeId === 'craft_ammo_light',
      );
    expect(knownEntry).toMatchObject({ known: true, canBuy: false, error: 'already_known' });
  });

  it('training rejects an unknown recipe and a character outside a workshop', async () => {
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_does_not_exist' },
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error).toBe('not_found');

    updateCharacter(db, { id: 1, location_id: 'ash_fields' });
    const away = await app.inject({
      method: 'POST',
      url: '/api/craft/train',
      payload: { recipeId: 'craft_ammo_light' },
    });
    expect(away.statusCode).toBe(400);
    expect(away.json().error).toBe('not_in_city');
  });
});
