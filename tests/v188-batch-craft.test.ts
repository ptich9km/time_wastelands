// v1.88: an instant recipe can be crafted in bulk — one request for the whole
// pile instead of 140 clicks. Materials cap the batch, a timed recipe still owns
// a single job slot, and a batch that does not fit loses nothing.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { insertKnownRecipe } from '../server/db/craft-repo';
import {
  craft,
  craftableTimes,
  getRecipe,
  MAX_CRAFT_BATCH,
} from '../server/game/entities/craft';
import { craftRoutes } from '../server/api/craft';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import type { Item } from '../server/schemas/items';
import type { Recipe } from '../server/schemas/recipes';
import type { InventoryRow } from '../server/db/inventory-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData: GameData = loadGameData(DATA_DIR);
const RECIPES = gameData.recipes.recipes;
const ITEMS = gameData.items.items;
const THREAD = 'craft_thread';
const JOB_RECIPE = 'craft_spore_antidote';

setI18n(loadI18n(DATA_DIR));

function makeDb(withBag = true): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Прядильщик',
    startLocationId: 'zarya',
    items: ITEMS,
    newGame: true,
  });
  updateCharacter(db, { id: 1, level: 2, money: 1000 });
  insertKnownRecipe(db, THREAD);
  insertKnownRecipe(db, JOB_RECIPE);
  if (withBag) addItem(db, 'duffel_bag', 1, 'backpack');
  return db;
}

function count(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

const threadRecipe = getRecipe(THREAD, RECIPES)!;
const jobRecipe = getRecipe(JOB_RECIPE, RECIPES)!;

describe('v1.88 batch crafting', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('crafts the whole pile in one call: 140 fiber becomes 280 thread', () => {
    addItem(db, 'plant_fiber', 140);
    const result = craft(db, getCharacter(db)!, THREAD, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      qty: 140,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.crafted).toBe(140);
    expect(result.output).toEqual({ itemId: 'thread', qty: 2 });
    expect(count(db, 'thread')).toBe(280);
    expect(count(db, 'plant_fiber')).toBe(0);
  });

  it('clamps the request to the materials that exist', () => {
    addItem(db, 'plant_fiber', 10);
    const result = craft(db, getCharacter(db)!, THREAD, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      qty: 9999,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.crafted).toBe(10);
    expect(count(db, 'thread')).toBe(20);
    expect(count(db, 'plant_fiber')).toBe(0);
  });

  it('keeps a timed recipe at one job and refuses a second batch', () => {
    addItem(db, 'spore_sample', 20);
    addItem(db, 'chemicals', 20);
    const started = craft(db, getCharacter(db)!, JOB_RECIPE, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      now: 1_000_000,
      qty: 5,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.mode).toBe('job');
    // Inputs were taken for exactly one job, not five.
    expect(count(db, 'spore_sample')).toBe(18);
    expect(count(db, 'chemicals')).toBe(19);

    const again = craft(db, getCharacter(db)!, JOB_RECIPE, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      qty: 5,
    });
    expect(again).toEqual({ ok: false, error: 'job_in_progress' });
  });

  it('rolls the whole batch back when the backpack cannot hold the output', () => {
    // No backpack: `thread` is a misc item and the five pockets never fit one.
    db.close();
    db = makeDb(false);
    addItem(db, 'plant_fiber', 50);
    const result = craft(db, getCharacter(db)!, THREAD, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      qty: 50,
    });
    expect(result).toEqual({ ok: false, error: 'needs_backpack' });
    expect(count(db, 'plant_fiber')).toBe(50);
    expect(count(db, 'thread')).toBe(0);
  });

  it('sizes a batch from inputs, scrolls and the single job slot', () => {
    const rows = (itemId: string, qty: number) =>
      [{ itemId, qty }] as unknown as InventoryRow[];

    expect(craftableTimes(threadRecipe, rows('plant_fiber', 140), ITEMS, true)).toBe(140);
    expect(craftableTimes(threadRecipe, rows('plant_fiber', 0), ITEMS, true)).toBe(0);
    // A timed recipe always answers one: only one job may run.
    expect(craftableTimes(jobRecipe, rows('spore_sample', 40), ITEMS, true)).toBe(1);

    // An unlearned recipe is limited by the scroll stack it burns.
    const scroll: Item = {
      ...(ITEMS.find((item) => item.type === 'recipe') as Item),
      id: 'scroll_thread_test',
      type: 'recipe',
      recipeId: THREAD,
    };
    const held = [
      { itemId: 'plant_fiber', qty: 300 },
      { itemId: scroll.id, qty: 2 },
    ] as unknown as InventoryRow[];
    expect(craftableTimes(threadRecipe, held, [...ITEMS, scroll], false)).toBe(2);
    // Once learned, the scroll is irrelevant and materials decide.
    expect(craftableTimes(threadRecipe, held, [...ITEMS, scroll], true)).toBe(300);
  });

  it('caps a single request at MAX_CRAFT_BATCH', () => {
    expect(MAX_CRAFT_BATCH).toBeGreaterThan(100);
    addItem(db, 'plant_fiber', MAX_CRAFT_BATCH + 50);
    const result = craft(db, getCharacter(db)!, THREAD, RECIPES, {
      world: gameData.world,
      items: ITEMS,
      qty: MAX_CRAFT_BATCH + 50,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.mode !== 'instant') return;
    expect(result.crafted).toBe(MAX_CRAFT_BATCH);
  });
});

describe('v1.88 batch crafting API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    app.decorate('db', openDb(':memory:'));
    app.decorate('gameData', gameData as GameData);
    await app.register(craftRoutes);
    createCharacter(app.db, {
      name: 'Прядильщик',
      startLocationId: 'zarya',
      items: ITEMS,
      newGame: true,
    });
    updateCharacter(app.db, { id: 1, level: 2, money: 1000 });
    insertKnownRecipe(app.db, THREAD);
    addItem(app.db, 'duffel_bag', 1, 'backpack');
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
  });

  it('reports the batch size the materials allow and crafts it', async () => {
    addItem(app.db, 'plant_fiber', 60);
    const catalog = await app.inject({ method: 'GET', url: '/api/craft' });
    expect(catalog.statusCode).toBe(200);
    const entry = catalog
      .json()
      .recipes.find((recipe: { recipeId: string }) => recipe.recipeId === THREAD);
    expect(entry.canCraft).toBe(true);
    expect(entry.maxBatch).toBe(60);

    const made = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: THREAD, qty: 60 },
    });
    expect(made.statusCode, made.body).toBe(200);
    expect(made.json().mode).toBe('instant');
    expect(made.json().crafted).toBe(60);
    expect(made.json().requested).toBe(60);
    const thread = made
      .json()
      .inventory.filter((row: { itemId: string }) => row.itemId === 'thread')
      .reduce((sum: number, row: { qty: number }) => sum + row.qty, 0);
    expect(thread).toBe(120);
  });

  it('keeps the old single-craft reply shape when no qty is sent', async () => {
    addItem(app.db, 'plant_fiber', 4);
    const made = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: THREAD },
    });
    expect(made.statusCode, made.body).toBe(200);
    expect(made.json().crafted).toBe(1);
    expect(made.json().output).toEqual({ itemId: 'thread', qty: 2 });
    expect(count(app.db, 'plant_fiber')).toBe(3);
  });

  it('never lets a recipe with no materials report a batch', async () => {
    const catalog = await app.inject({ method: 'GET', url: '/api/craft' });
    const entry = catalog
      .json()
      .recipes.find((recipe: { recipeId: string }) => recipe.recipeId === THREAD);
    expect(entry.canCraft).toBe(false);
    expect(entry.maxBatch).toBe(0);
  });
});
