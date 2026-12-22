// v0.2-C6c: crafting content — 18 new recipes on top of the four C6a ones.
// Data-only checks: schema/refs are re-verified here so a broken recipe fails
// in tests even before `npm run validate-data`.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { getRecipe } from '../server/game/entities/craft';
import type { Recipe } from '../server/schemas/recipes';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const RECIPES = gameData.recipes.recipes;
const ITEM_IDS = new Set(gameData.items.items.map((item) => item.id));
const RECIPE_BY_ID = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));

const ORIGINAL_IDS = [
  'craft_medkit',
  'craft_ammo_light',
  'craft_energy_cell',
  'craft_leather_jacket',
];
const NEW_RECIPES = RECIPES.filter((recipe) => !ORIGINAL_IDS.includes(recipe.id));

/** Builds an output-item -> input-item graph and reports any cycle. */
function findItemCycle(recipes: Recipe[]): string[] | null {
  const edges = new Map<string, string[]>();
  for (const recipe of recipes) {
    const inputs = recipe.inputs.map((input) => input.itemId);
    edges.set(recipe.output.itemId, [
      ...(edges.get(recipe.output.itemId) ?? []),
      ...inputs,
    ]);
  }

  const color = new Map<string, 'gray' | 'black'>();
  const stack: string[] = [];

  function visit(itemId: string): string[] | null {
    const state = color.get(itemId);
    if (state === 'gray') {
      const start = stack.indexOf(itemId);
      return [...stack.slice(start), itemId];
    }
    if (state === 'black') return null;

    color.set(itemId, 'gray');
    stack.push(itemId);
    for (const next of edges.get(itemId) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    color.set(itemId, 'black');
    return null;
  }

  for (const itemId of edges.keys()) {
    const cycle = visit(itemId);
    if (cycle) return cycle;
  }
  return null;
}

describe('C6c: recipes content', () => {
  it('loads the C6c recipes and keeps the 4 original ones', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(19);
    // v0.32: 131 faction blueprint recipes joined the table.
    // v0.38: +234 recipes for the generated high-level variants.
    expect(RECIPES.length).toBe(660);
    expect(NEW_RECIPES.length).toBeGreaterThanOrEqual(24);
    for (const id of ORIGINAL_IDS) {
      expect(RECIPE_BY_ID.has(id)).toBe(true);
    }
  });

  it('has a recipe for every ammo type', () => {
    const ammoTypes = new Set(
      gameData.items.items
        .filter((item) => item.type === 'ammo')
        .map((item) => item.ammoType),
    );
    const craftedTypes = new Set(
      RECIPES.map((recipe) =>
        gameData.items.items.find((item) => item.id === recipe.output.itemId),
      )
        .filter((item) => item?.type === 'ammo')
        .map((item) => item.ammoType),
    );
    for (const type of ammoTypes) {
      expect(craftedTypes.has(type), type).toBe(true);
    }
  });

  it('has unique recipe ids', () => {
    const ids = RECIPES.map((recipe) => recipe.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every input item exists in items.json', () => {
    for (const recipe of RECIPES) {
      for (const input of recipe.inputs) {
        expect(ITEM_IDS.has(input.itemId), `${recipe.id}: ${input.itemId}`).toBe(true);
      }
    }
  });

  it('every output item exists in items.json', () => {
    for (const recipe of RECIPES) {
      expect(ITEM_IDS.has(recipe.output.itemId), recipe.id).toBe(true);
    }
  });

  it('new recipes stay within the playable level range', () => {
    // v0.26: nothing is starter any more, so level 1 is allowed again — but
    // every level-1 recipe must be obtainable (workshop catalog or a quest).
    for (const recipe of NEW_RECIPES) {
      expect(recipe.requirements.level, recipe.id).toBeGreaterThanOrEqual(1);
      // 22 is the level cap; the refined psi kit sits at 12 and the named
      // backpacks at 15, so the bound is the cap itself.
      expect(recipe.requirements.level, recipe.id).toBeLessThanOrEqual(22);
    }
  });

  it('every level-1 recipe is obtainable from the workshop or a quest', () => {
    const training = new Set(
      (gameData.training?.offers ?? []).map((offer) => offer.recipeId),
    );
    const questRecipes = new Set<string>();
    for (const quest of gameData.quests.quests) {
      for (const id of quest.startRecipes) questRecipes.add(id);
      for (const id of quest.rewards.recipes) questRecipes.add(id);
      for (const option of quest.choice?.options ?? []) {
        for (const id of option.recipeIds) questRecipes.add(id);
      }
    }
    const scrollRecipes = new Set(
      gameData.items.items
        .filter((item) => item.type === 'recipe')
        .map((item) => (item as { recipeId?: string }).recipeId ?? ''),
    );
    for (const recipe of RECIPES.filter((entry) => entry.requirements.level === 1)) {
      // v0.70: cooking recipes unlock automatically from the cooking skill.
      if (recipe.requirements.cooking !== undefined) continue;
      // v1.51: gear recipes are taught by one-use blueprints (library etc.).
      expect(
        training.has(recipe.id) || questRecipes.has(recipe.id) || scrollRecipes.has(recipe.id),
        `${recipe.id} is level 1 but nothing teaches it`,
      ).toBe(true);
    }
  });

  it('every recipe requires level >= 1 and has a non-negative craftTime', () => {
    for (const recipe of RECIPES) {
      expect(recipe.requirements.level, recipe.id).toBeGreaterThanOrEqual(1);
      expect(recipe.craftTime, recipe.id).toBeGreaterThanOrEqual(0);
    }
    // v0.3: basic recipes stay instant, advanced ones use real-time jobs.
    expect(getRecipe('craft_medkit', RECIPES)?.craftTime).toBe(0);
    // v0.5-fix: ammo is instant so a novice immediately sees the rounds in the
    // backpack instead of an easy-to-miss finished job.
    expect(getRecipe('craft_ammo_light', RECIPES)?.craftTime).toBe(0);
    expect(getRecipe('craft_large_medkit', RECIPES)?.craftTime).toBeGreaterThan(0);
  });

  it('has no cyclic recipes at the item level', () => {
    expect(findItemCycle(RECIPES)).toBeNull();
  });

  it('keeps the original recipe definitions (ammo is taught by the basics quest)', () => {
    expect(getRecipe('craft_medkit', RECIPES)).toMatchObject({
      requirements: { level: 1 },
      inputs: [{ itemId: 'bandage', qty: 2 }, { itemId: 'chemicals', qty: 1 }],
      output: { itemId: 'medkit', qty: 1 },
    });
    expect(getRecipe('craft_ammo_light', RECIPES)).toMatchObject({
      requirements: { level: 1 },
      inputs: [
        { itemId: 'scrap_metal', qty: 2 },
        { itemId: 'sulfur', qty: 1 },
        { itemId: 'coal', qty: 1 },
      ],
      output: { itemId: 'ammo_light', qty: 2 },
      starter: false,
    });
    expect(getRecipe('craft_energy_cell', RECIPES)).toMatchObject({
      requirements: { level: 3 },
      inputs: [{ itemId: 'electronics', qty: 2 }, { itemId: 'chemicals', qty: 1 }],
      output: { itemId: 'energy_cell', qty: 1 },
    });
    expect(getRecipe('craft_leather_jacket', RECIPES)).toMatchObject({
      requirements: { level: 1 },
      inputs: [
        { itemId: 'leather', qty: 3 },
        { itemId: 'thread', qty: 2 },
      ],
      output: { itemId: 'leather_jacket', qty: 1 },
    });
  });

  it('craft_electronics is one-way: scrap_metal + rare_crystal -> electronics', () => {
    const electronics = getRecipe('craft_electronics', RECIPES)!;
    expect(electronics.inputs).toEqual([
      { itemId: 'scrap_metal', qty: 2 },
      { itemId: 'rare_crystal', qty: 1 },
    ]);
    expect(electronics.output).toEqual({ itemId: 'electronics', qty: 1 });

    // Nothing turns electronics back into scrap_metal or rare_crystal.
    for (const recipe of RECIPES) {
      if (recipe.output.itemId !== 'scrap_metal' && recipe.output.itemId !== 'rare_crystal') {
        continue;
      }
      const inputs = recipe.inputs.map((input) => input.itemId);
      expect(inputs).not.toContain('electronics');
    }
  });

  it('craft_titan_armor consumes a hitech_vest (upgrade, not a cycle)', () => {
    const titan = getRecipe('craft_titan_armor', RECIPES)!;
    expect(titan.inputs).toEqual([
      { itemId: 'heavy_alloy', qty: 10 },
      { itemId: 'hitech_vest', qty: 1 },
      { itemId: 'electronics', qty: 4 },
      { itemId: 'leather_heavy', qty: 15 },
      { itemId: 'thread', qty: 8 },
    ]);
    expect(titan.output).toEqual({ itemId: 'titan_armor', qty: 1 });

    // hitech_vest is produced by its own recipe and never requires titan_armor.
    const vest = getRecipe('craft_hitech_vest', RECIPES)!;
    expect(vest.output.itemId).toBe('hitech_vest');
    expect(vest.inputs.map((input) => input.itemId)).not.toContain('titan_armor');
  });

  it('craft_ammo_ap upgrades ammo_medium without a reverse recipe', () => {
    const ap = getRecipe('craft_ammo_ap', RECIPES)!;
    expect(ap.inputs).toEqual([
      { itemId: 'ammo_medium', qty: 4 },
      { itemId: 'sulfur', qty: 2 },
      { itemId: 'scrap_metal', qty: 1 },
      { itemId: 'coal', qty: 1 },
    ]);
    expect(ap.output).toEqual({ itemId: 'ammo_ap', qty: 1 });

    const medium = getRecipe('craft_ammo_medium', RECIPES)!;
    expect(medium.inputs.map((input) => input.itemId)).not.toContain('ammo_ap');
  });

  it('every recipe has RU and EN name/description keys', () => {
    for (const recipe of RECIPES) {
      for (const lang of ['ru', 'en'] as const) {
        expect(gameData.i18n[lang][recipe.nameKey], `${lang}:${recipe.nameKey}`).toBeTruthy();
        expect(gameData.i18n[lang][recipe.descriptionKey], `${lang}:${recipe.descriptionKey}`).toBeTruthy();
      }
    }
  });
});
