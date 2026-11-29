// v0.2-C6a: crafting core — recipe lookup, possibility check and the atomic
// craft. `recipes_known` exists for v0.3 learning, so every recipe is treated
// as known here and canCraft does not consult the table.

import type Database from 'better-sqlite3';
import { addItem, getInventory, removeItem, type InventoryRow } from '../../db/inventory-repo';
import { getCharacter as getCharacterRow } from '../../db/character-repo';
import type { Recipe, RecipeOutput } from '../../schemas/recipes';
import type { WorldFile } from '../../schemas/world';
import type { Character } from './character';

export interface MissingIngredient {
  itemId: string;
  need: number;
  have: number;
}

export type CanCraftError = 'not_in_city' | 'level' | 'missing_ingredients' | 'profession';

export type CanCraftResult =
  | { ok: true }
  | { ok: false; error: CanCraftError; missing?: MissingIngredient[] };

export type CraftError = 'not_found' | CanCraftError;

export type CraftResult =
  | {
      ok: true;
      character: Character;
      inventory: InventoryRow[];
      output: RecipeOutput;
    }
  | { ok: false; error: CraftError; missing?: MissingIngredient[] };

export function getRecipe(recipeId: string, recipes: Recipe[]): Recipe | null {
  return recipes.find((recipe) => recipe.id === recipeId) ?? null;
}

export function getAllRecipes(recipes: Recipe[]): Recipe[] {
  return recipes;
}

/** Total quantity of an item across every inventory row. */
function countItem(inventory: InventoryRow[], itemId: string): number {
  return inventory
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

/**
 * Checks location, level, profession and ingredients. When `world` is passed,
 * the character must stand in a city; the check is first so the UI never offers
 * a craft the POST would reject with `not_in_city`. `db` is accepted for the
 * future recipes_known lookup (v0.3) and is intentionally unused in C6a.
 */
export function canCraft(
  db: Database.Database,
  character: Character,
  recipe: Recipe,
  inventory: InventoryRow[],
  world?: WorldFile,
): CanCraftResult {
  void db;

  if (world) {
    const location = world.locations.find((loc) => loc.id === character.location_id);
    if (!location || location.type !== 'city') {
      return { ok: false, error: 'not_in_city' };
    }
  }

  if (character.level < recipe.requirements.level) {
    return { ok: false, error: 'level' };
  }

  const requiredProfession = recipe.requirements.profession;
  if (requiredProfession !== undefined && character.profession !== requiredProfession) {
    return { ok: false, error: 'profession' };
  }

  const missing: MissingIngredient[] = [];
  for (const input of recipe.inputs) {
    const have = countItem(inventory, input.itemId);
    if (have < input.qty) {
      missing.push({ itemId: input.itemId, need: input.qty, have });
    }
  }
  if (missing.length > 0) {
    return { ok: false, error: 'missing_ingredients', missing };
  }
  return { ok: true };
}

/**
 * Consumes `qty` of `itemId`, unequipped rows first, then equipped ones.
 * Callers must have verified availability with canCraft.
 */
function consumeItem(db: Database.Database, itemId: string, qty: number): void {
  const rows = db
    .prepare(
      `SELECT id, qty, equipped_slot FROM inventory
       WHERE character_id = 1 AND item_id = ?
       ORDER BY (equipped_slot IS NOT NULL), id`,
    )
    .all(itemId) as { id: number; qty: number; equipped_slot: string | null }[];

  let left = qty;
  for (const row of rows) {
    if (left <= 0) break;
    const take = Math.min(row.qty, left);
    removeItem(db, row.id, take);
    left -= take;
  }
}

/**
 * Validates and crafts inside one transaction: ingredients out, output in.
 * When `world` is passed, the character must stand in a city (the API always
 * does; unit tests may omit it to exercise the recipe alone).
 */
export function craft(
  db: Database.Database,
  character: Character,
  recipeId: string,
  recipes: Recipe[],
  options: { world?: WorldFile } = {},
): CraftResult {
  const recipe = getRecipe(recipeId, recipes);
  if (!recipe) return { ok: false, error: 'not_found' };

  const check = canCraft(db, character, recipe, getInventory(db), options.world);
  if (!check.ok) {
    return { ok: false, error: check.error, ...(check.missing ? { missing: check.missing } : {}) };
  }

  const apply = db.transaction(() => {
    for (const input of recipe.inputs) {
      consumeItem(db, input.itemId, input.qty);
    }
    addItem(db, recipe.output.itemId, recipe.output.qty);
  });
  apply();

  return {
    ok: true,
    character: getCharacterRow(db) ?? character,
    inventory: getInventory(db),
    output: recipe.output,
  };
}
