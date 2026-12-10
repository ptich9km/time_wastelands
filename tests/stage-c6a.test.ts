// v0.2-C6a: crafting framework — recipes data/schema, recipes_known table,
// canCraft/craft, and the /api/craft routes (the UI is C6b).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import {
  canCraft,
  craft,
  getAllRecipes,
  getRecipe,
} from '../server/game/entities/craft';
import { craftRoutes } from '../server/api/craft';
import { loadGameData, crossValidate, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  createRecipesFileSchema,
  RecipesFileSchema,
  type Recipe,
  type RecipesFile,
} from '../server/schemas/recipes';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const RECIPES = gameData.recipes.recipes;

function refs() {
  return {
    itemIds: new Set(gameData.items.items.map((item) => item.id)),
    professionIds: new Set(gameData.professions.professions.map((profession) => profession.id)),
  };
}

function makeDb(locationId = 'zarya'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Мастер',
    startLocationId: locationId,
    items: gameData.items.items,
  });
  // These tests predate recipe learning: keep all recipes known.
  const insert = db.prepare(
    'INSERT OR IGNORE INTO recipes_known (character_id, recipe_id) VALUES (1, ?)',
  );
  for (const recipe of gameData.recipes.recipes) insert.run(recipe.id);
  return db;
}

function countItem(db: Database.Database, itemId: string): number {
  return getInventory(db)
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

describe('data/recipes.json + RecipesFileSchema', () => {
  it('загружает рецепты, i18n-ключи есть в обоих языках', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(19);
    for (const recipe of RECIPES) {
      expect(gameData.i18n.ru[recipe.nameKey]).toBeTruthy();
      expect(gameData.i18n.en[recipe.nameKey]).toBeTruthy();
      expect(gameData.i18n.ru[recipe.descriptionKey]).toBeTruthy();
      expect(gameData.i18n.en[recipe.descriptionKey]).toBeTruthy();
    }
    expect(getRecipe('craft_medkit', RECIPES)?.output.itemId).toBe('medkit');
    expect(getRecipe('ghost_recipe', RECIPES)).toBeNull();
    expect(getAllRecipes(RECIPES)).toHaveLength(RECIPES.length);
  });

  it('несуществующий input.itemId → ошибка схемы', () => {
    const bad = {
      version: '1.0',
      recipes: [
        {
          ...RECIPES[0],
          inputs: [{ itemId: 'ghost_item', qty: 1 }],
        },
      ],
    };
    expect(() => createRecipesFileSchema(refs()).parse(bad)).toThrow();
  });

  it('несуществующий output.itemId → ошибка схемы', () => {
    const bad = {
      version: '1.0',
      recipes: [
        {
          ...RECIPES[0],
          output: { itemId: 'ghost_item', qty: 1 },
        },
      ],
    };
    expect(() => createRecipesFileSchema(refs()).parse(bad)).toThrow();
  });

  it('несуществующая profession → ошибка схемы', () => {
    const bad = {
      version: '1.0',
      recipes: [
        {
          ...RECIPES[0],
          requirements: { level: 1, profession: 'ghost_profession' },
        },
      ],
    };
    expect(() => createRecipesFileSchema(refs()).parse(bad)).toThrow();
  });

  it('дубликат recipe.id → ошибка', () => {
    const bad = { version: '1.0', recipes: [RECIPES[0], RECIPES[0]] };
    expect(() => RecipesFileSchema.parse(bad)).toThrow();
  });

  it('crossValidate: неизвестный output.itemId → ошибка', () => {
    const badRecipes: RecipesFile = {
      version: '1.0',
      recipes: [{ ...RECIPES[0], output: { itemId: 'ghost_item', qty: 1 } }],
    };
    expect(() => crossValidate({ ...gameData, recipes: badRecipes } as GameData)).toThrow();
  });
});

describe('canCraft', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  const medkit = () => getRecipe('craft_medkit', RECIPES)!;

  it('level ниже требования → level', () => {
    const character = updateCharacter(db, { id: 1, level: 1 });
    const energy = getRecipe('craft_energy_cell', RECIPES)!;
    addItem(db, 'electronics', 2);
    addItem(db, 'chemicals', 1);
    expect(canCraft(db, character, energy, getInventory(db)))
      .toEqual({ ok: false, error: 'level' });
  });

  it('нет ингредиентов → missing_ingredients с missing', () => {
    const character = getCharacter(db)!;
    expect(canCraft(db, character, medkit(), getInventory(db))).toEqual({
      ok: false,
      error: 'missing_ingredients',
      missing: [
        { itemId: 'bandage', need: 2, have: 0 },
        { itemId: 'chemicals', need: 1, have: 0 },
      ],
    });
  });

  it('не совпадает профессия → profession', () => {
    const recipe: Recipe = {
      ...medkit(),
      id: 'craft_medkit_engineer',
      requirements: { level: 1, profession: 'engineer' },
    };
    db.prepare(
      'INSERT OR IGNORE INTO recipes_known (character_id, recipe_id) VALUES (1, ?)',
    ).run(recipe.id);
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    expect(canCraft(db, getCharacter(db)!, recipe, getInventory(db)))
      .toEqual({ ok: false, error: 'profession' });

    updateCharacter(db, { id: 1, profession: 'medic' });
    expect(canCraft(db, getCharacter(db)!, recipe, getInventory(db)))
      .toEqual({ ok: false, error: 'profession' });

    updateCharacter(db, { id: 1, profession: 'engineer' });
    expect(canCraft(db, getCharacter(db)!, recipe, getInventory(db))).toEqual({ ok: true });
  });

  it('всё есть → ok', () => {
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    expect(canCraft(db, getCharacter(db)!, medkit(), getInventory(db))).toEqual({ ok: true });
  });

  it('в пустоши → not_in_city для всех рецептов (проверяется до level/ingredients)', () => {
    updateCharacter(db, { id: 1, location_id: 'old_crossing' });
    const character = getCharacter(db)!;
    const inventory = getInventory(db);
    for (const recipe of RECIPES) {
      expect(canCraft(db, character, recipe, inventory, gameData.world)).toEqual({
        ok: false,
        error: 'not_in_city',
      });
    }
  });

  it('caravan_stop is a camp with a workshop (crafting flag)', () => {
    updateCharacter(db, { id: 1, location_id: 'caravan_stop' });
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    expect(
      canCraft(db, getCharacter(db)!, medkit(), getInventory(db), gameData.world),
    ).toEqual({ ok: true });
  });

  it('в городе → проверяются level/ingredients, а не location', () => {
    const character = getCharacter(db)!;
    expect(canCraft(db, character, medkit(), getInventory(db), gameData.world)).toEqual({
      ok: false,
      error: 'missing_ingredients',
      missing: [
        { itemId: 'bandage', need: 2, have: 0 },
        { itemId: 'chemicals', need: 1, have: 0 },
      ],
    });
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    expect(canCraft(db, character, medkit(), getInventory(db), gameData.world)).toEqual({
      ok: true,
    });
  });
});

describe('craft', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('успех: ингредиенты убраны, output добавлен', () => {
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    const medkitsBefore = countItem(db, 'medkit');

    const result = craft(db, getCharacter(db)!, 'craft_medkit', RECIPES, {
      world: gameData.world,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.mode === 'instant') {
      expect(result.output).toEqual({ itemId: 'medkit', qty: 1 });
      expect(result.inventory.some((row) => row.itemId === 'bandage')).toBe(false);
    }
    expect(countItem(db, 'medkit')).toBe(medkitsBefore + 1);
    expect(countItem(db, 'bandage')).toBe(0);
    expect(countItem(db, 'chemicals')).toBe(0);
  });

  it('не в городе → not_in_city, инвентарь не тронут', () => {
    updateCharacter(db, { id: 1, location_id: 'ash_fields' });
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);

    const result = craft(db, getCharacter(db)!, 'craft_medkit', RECIPES, {
      world: gameData.world,
    });
    expect(result).toEqual({ ok: false, error: 'not_in_city' });
    expect(countItem(db, 'bandage')).toBe(2);
    expect(countItem(db, 'chemicals')).toBe(1);
  });

  it('транзакция: сбой при выдаче output откатывает списание ингредиентов', () => {
    addItem(db, 'thread', 2);
    addItem(db, 'leather', 2);
    db.exec(
      `CREATE TRIGGER fail_leather_jacket BEFORE INSERT ON inventory
       WHEN NEW.item_id = 'leather_jacket'
       BEGIN SELECT RAISE(ABORT, 'boom'); END;`,
    );

    expect(() =>
      craft(db, getCharacter(db)!, 'craft_leather_jacket', RECIPES, {
        world: gameData.world,
      }),
    ).toThrow(/boom/);

    // Ingredients are back: the transaction rolled the removals back.
    expect(countItem(db, 'thread')).toBe(2);
    expect(countItem(db, 'leather')).toBe(2);
    // Only the equipped starter jacket remains.
    expect(countItem(db, 'leather_jacket')).toBe(1);
  });

  it('нехватка ингредиентов → missing_ingredients, ничего не меняется', () => {
    addItem(db, 'bandage', 1);
    const result = craft(db, getCharacter(db)!, 'craft_medkit', RECIPES, {
      world: gameData.world,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('missing_ingredients');
      expect(result.missing).toEqual([
        { itemId: 'bandage', need: 2, have: 1 },
        { itemId: 'chemicals', need: 1, have: 0 },
      ]);
    }
    expect(countItem(db, 'bandage')).toBe(1);
  });

  it('несуществующий рецепт → not_found', () => {
    expect(craft(db, getCharacter(db)!, 'ghost_recipe', RECIPES, { world: gameData.world }))
      .toEqual({ ok: false, error: 'not_found' });
  });
});

describe('craft REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(craftRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/craft → все рецепты, canCraft для каждого', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/craft' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.recipes).toHaveLength(RECIPES.length);

    const byId = new Map(
      body.recipes.map(
        (recipe: { recipeId: string }) => [recipe.recipeId, recipe] as const,
      ),
    );
    expect(byId.get('craft_medkit')).toMatchObject({
      canCraft: false,
      error: 'missing_ingredients',
      inputs: [
        { itemId: 'bandage', qty: 2 },
        { itemId: 'chemicals', qty: 1 },
      ],
      output: { itemId: 'medkit', qty: 1 },
    });
    // v0.5-fix: light/medium/heavy ammo are starter, level-1 recipes so a
    // novice can load the gun they just crafted; ingredients are drop resources.
    expect(byId.get('craft_ammo_light')).toMatchObject({
      canCraft: false,
      error: 'missing_ingredients',
    });
    expect(byId.get('craft_energy_cell')).toMatchObject({ canCraft: false, error: 'level' });
    expect(byId.get('craft_leather_jacket')).toMatchObject({
      canCraft: false,
      error: 'missing_ingredients',
    });
  });

  it('GET /api/craft: с ингредиентами craft_medkit доступен', async () => {
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    const res = await app.inject({ method: 'GET', url: '/api/craft' });
    const medkit = res.json().recipes.find(
      (recipe: { recipeId: string }) => recipe.recipeId === 'craft_medkit',
    );
    expect(medkit.canCraft).toBe(true);
    expect(medkit.error).toBeUndefined();
  });

  it('GET /api/craft в пустоши → not_in_city для всех рецептов', async () => {
    updateCharacter(db, { id: 1, location_id: 'old_crossing' });
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    const res = await app.inject({ method: 'GET', url: '/api/craft' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.recipes).toHaveLength(RECIPES.length);
    for (const recipe of body.recipes) {
      expect(recipe.canCraft).toBe(false);
      expect(recipe.error).toBe('not_in_city');
    }
  });

  it('POST /api/craft → 200, medkit +1, bandage -2, chemicals -1', async () => {
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    const res = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: 'craft_medkit' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.output).toEqual({ itemId: 'medkit', qty: 1 });
    expect(body.character.id).toBe(1);
    expect(body.inventory.filter((row: { itemId: string }) => row.itemId === 'bandage')).toEqual([]);
    expect(countItem(db, 'medkit')).toBe(3);
    expect(countItem(db, 'chemicals')).toBe(0);
  });

  it('POST /api/craft в пустоши → 400 not_in_city', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_fields' });
    addItem(db, 'bandage', 2);
    addItem(db, 'chemicals', 1);
    const res = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: 'craft_medkit' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'not_in_city' });
  });

  it('POST /api/craft без ингредиентов → 400 missing_ingredients', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: 'craft_medkit' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('missing_ingredients');
    expect(res.json().missing).toEqual([
      { itemId: 'bandage', need: 2, have: 0 },
      { itemId: 'chemicals', need: 1, have: 0 },
    ]);
  });

  it('POST /api/craft неизвестный рецепт → 400 not_found', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/craft',
      payload: { recipeId: 'ghost_recipe' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'not_found' });
  });
});
