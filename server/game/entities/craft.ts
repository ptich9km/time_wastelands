// v0.2-C6a: crafting core — recipe lookup, possibility check, the instant
// craft and (v0.3) real-time jobs plus recipe learning.

import type Database from 'better-sqlite3';
import { addItem, getInventory, removeItem, type InventoryRow } from '../../db/inventory-repo';
import { getCharacter as getCharacterRow, updateCharacter } from '../../db/character-repo';
import { canFitEntries } from '../items/capacity';
import {
  getActiveCraftJob,
  getKnownRecipeIds,
  insertCraftJob,
  insertKnownRecipe,
  markCraftJobClaimed,
  type CraftJobRow,
} from '../../db/craft-repo';
import type { Recipe, RecipeOutput } from '../../schemas/recipes';
import type { WorldFile } from '../../schemas/world';
import type { Item } from '../../schemas/items';
import type { Quest } from '../../schemas/quests';
import type { Character } from './character';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import type { LevelTable } from '../../schemas/level_table';
import type { XpConfig } from '../../schemas/battle_config';
import { activeCharacterId } from '../../db/context';

// v1.99.1: crafting grants character XP. Arcade + light grind design: high-tier
// recipes are a real XP source, so the level-15..22 wall is filled by an
// activity, not by mob grinding alone. Rate: 60 XP per recipe level per made
// item — a tier-1 craft is pocket change, a tier-22 scroll is ~1300 XP.
export const CRAFT_XP_PER_LEVEL = 60;

export interface XpGain {
  xpGained: number;
  levelUp: boolean;
  newLevel?: number;
}

export interface CraftProgressionDeps {
  levelTable: LevelTable;
  xpConfig: XpConfig;
  perkBonuses?: { maxHpFlat?: number; apFlat?: number };
  professionBonuses?: { maxHpFlat?: number; apFlat?: number };
}

/**
 * Grants XP for crafting (per made item) and applies level-ups in place.
 * Mirrors the quest/mission level-up loop. Returns null when no progression
 * deps are provided (tests) — XP is simply skipped then.
 */
function grantCraftXp(
  db: Database.Database,
  recipe: Recipe,
  copies: number,
  deps?: CraftProgressionDeps,
): XpGain | null {
  if (!deps) return null;
  const xpGained = CRAFT_XP_PER_LEVEL * recipe.requirements.level * Math.max(1, copies);
  const row = getCharacterRow(db);
  if (!row) return null;
  const current = row;
  let newXp = current.xp + xpGained;
  let levelable = {
    str: current.str,
    agi: current.agi,
    int: current.int,
    end: current.end,
    per: current.per,
    intel: current.intel,
    hp: current.hp_current,
    hpMax: current.hp_max,
    apMax: current.ap_max,
    level: current.level,
    perkPoints: current.perk_points,
    statPoints: current.stat_points,
  };
  const maxLevel = Math.max(...deps.levelTable.levels.map((level) => level.level));
  while (
    levelable.level < maxLevel &&
    newXp >= xpToNextLevel({ level: levelable.level, config: deps.xpConfig, levelTable: deps.levelTable })
  ) {
    const need = xpToNextLevel({ level: levelable.level, config: deps.xpConfig, levelTable: deps.levelTable });
    const up = applyLevelUp({
      character: levelable,
      newLevel: levelable.level + 1,
      levelTable: deps.levelTable,
      perkBonuses: deps.perkBonuses,
      professionBonuses: deps.professionBonuses,
    });
    if (!up.leveled) break;
    levelable = up.character;
    newXp -= need;
  }
  updateCharacter(db, {
    id: current.id,
    xp: newXp,
    level: levelable.level,
    str: levelable.str,
    agi: levelable.agi,
    int: levelable.int,
    end: levelable.end,
    per: levelable.per,
    intel: levelable.intel,
    hp_current: levelable.hp,
    hp_max: levelable.hpMax,
    ap_max: levelable.apMax,
    perk_points: levelable.perkPoints,
    stat_points: levelable.statPoints,
  });
  return {
    xpGained,
    levelUp: levelable.level > current.level,
    newLevel: levelable.level > current.level ? levelable.level : undefined,
  };
}
import { incrementSkill, cookingSkillLevel, getSkill } from './skills';
import { ensureCookingRecipes, isCookingRecipe, DEFAULT_COOKING_CONFIG } from './cooking';
import type { SkillConfig } from '../../schemas/battle_config';

export interface MissingIngredient {
  itemId: string;
  need: number;
  have: number;
}

class CapacityError extends Error {
  constructor(public readonly code: 'inventory_full' | 'needs_backpack') {
    super(code);
  }
}

export type CanCraftError =
  | 'not_in_city'
  | 'level'
  | 'profession'
  | 'cooking'
  | 'not_known'
  | 'job_in_progress'
  | 'missing_ingredients';

export type CanCraftResult =
  | { ok: true }
  | { ok: false; error: CanCraftError; missing?: MissingIngredient[] };

export type CraftError =
  | 'not_found'
  | CanCraftError
  | 'inventory_full'
  | 'needs_backpack';

export type CraftResult =
  | {
      ok: true;
      mode: 'instant';
      character: Character;
      inventory: InventoryRow[];
      output: RecipeOutput;
      /** v1.88: how many times the recipe ran (1 without an explicit batch). */
      crafted: number;
      /** v1.99.1: crafting grants XP (per recipe level per made item). */
      xpGained?: number;
      levelUp?: boolean;
      newLevel?: number;
    }
  | {
      ok: true;
      mode: 'job';
      character: Character;
      inventory: InventoryRow[];
      job: ActiveCraftJob;
    }
  | { ok: false; error: CraftError; missing?: MissingIngredient[] };

export interface ActiveCraftJob {
  id: number;
  recipeId: string;
  nameKey: string;
  output: RecipeOutput;
  startedAt: string;
  finishesAt: string;
  remainingMs: number;
  ready: boolean;
}

export type LearnError =
  | 'not_found'
  | 'already_known'
  | 'level'
  | 'profession'
  | 'not_enough_money';

export type LearnResult =
  | { ok: true; character: Character; recipeId: string }
  | { ok: false; error: LearnError };

export type ClaimResult =
  | {
      ok: true;
      character: Character;
      inventory: InventoryRow[];
      output: RecipeOutput;
      jobId: number;
      /** v1.99.1: XP paid at claim time (per recipe level). */
      xpGained?: number;
      levelUp?: boolean;
      newLevel?: number;
    }
  | {
      ok: false;
      error: 'no_job' | 'not_ready' | 'not_found' | 'inventory_full' | 'needs_backpack';
      remainingMs?: number;
    };

const STARTER_META_KEY = 'recipes_seeded_v03';

export function getRecipe(recipeId: string, recipes: Recipe[]): Recipe | null {
  return recipes.find((recipe) => recipe.id === recipeId) ?? null;
}

export function getAllRecipes(recipes: Recipe[]): Recipe[] {
  return recipes;
}

/** One-use recipe scrolls currently in the backpack, keyed by recipe id. */
export function getHeldRecipeIds(inventory: InventoryRow[], items: Item[]): Set<string> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const held = new Set<string>();
  for (const row of inventory) {
    const item = byId.get(row.itemId);
    if (item?.type === 'recipe' && row.qty > 0) held.add(item.recipeId);
  }
  return held;
}

function findRecipeScroll(
  inventory: InventoryRow[],
  items: Item[],
  recipeId: string,
): string | null {
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const row of inventory) {
    const item = byId.get(row.itemId);
    if (item?.type === 'recipe' && item.recipeId === recipeId && row.qty > 0) {
      return item.id;
    }
  }
  return null;
}

/** Total quantity of an item across every inventory row. */
function countItem(inventory: InventoryRow[], itemId: string): number {
  return inventory
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + row.qty, 0);
}

/**
 * Starter recipes are known from the first workbench visit. The marker in
 * `meta` records the seed, but it is not an early return: when a later version
 * adds a starter recipe (v0.5-fix added the three basic ammo recipes), existing
 * characters with the marker must receive it too. Every call re-applies the
 * starter set with INSERT OR IGNORE, which is idempotent and cheap.
 */
export function ensureStarterRecipes(db: Database.Database, recipes: Recipe[]): void {
  // v0.5: the marker is per character. A global marker made new characters on
  // an existing account miss the starter recipes entirely.
  const markerKey = `${STARTER_META_KEY}:${activeCharacterId(db)}`;
  db.transaction(() => {
    for (const recipe of recipes) {
      if (recipe.starter) insertKnownRecipe(db, recipe.id);
    }
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
      markerKey,
      new Date().toISOString(),
    );
  })();
}

/**
 * Workshop availability: cities always have one, other locations only with the
 * explicit `crafting` flag (the caravan stop). Recipe trading and upgrades use
 * the same rule as crafting.
 */
export function isWorkshopLocation(
  world: WorldFile | undefined,
  locationId: string,
): boolean {
  if (!world) return true;
  const location = world.locations.find((loc) => loc.id === locationId);
  return Boolean(location && (location.type === 'city' || location.crafting));
}

/**
 * Checks location, level, profession, learned recipe, active job and
 * ingredients. When `world` is passed, the character must stand in a workshop.
 */
export function canCraft(
  db: Database.Database,
  character: Character,
  recipe: Recipe,
  inventory: InventoryRow[],
  world?: WorldFile,
  items: Item[] = [],
): CanCraftResult {
  if (!isWorkshopLocation(world, character.location_id)) {
    return { ok: false, error: 'not_in_city' };
  }

  if (character.level < recipe.requirements.level) {
    return { ok: false, error: 'level' };
  }

  const requiredProfession = recipe.requirements.profession;
  if (requiredProfession !== undefined && character.profession !== requiredProfession) {
    return { ok: false, error: 'profession' };
  }

  const requiredCooking = recipe.requirements.cooking;
  if (
    requiredCooking !== undefined &&
    cookingSkillLevel(getSkill(db, 'cooking')) < requiredCooking
  ) {
    return { ok: false, error: 'cooking' };
  }

  const known = getKnownRecipeIds(db).has(recipe.id);
  if (!known && !findRecipeScroll(inventory, items, recipe.id)) {
    return { ok: false, error: 'not_known' };
  }

  if (getActiveCraftJob(db)) {
    return { ok: false, error: 'job_in_progress' };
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
       WHERE character_id = ? AND item_id = ?
       ORDER BY (equipped_slot IS NOT NULL), id`,
    )
    .all(activeCharacterId(db), itemId) as { id: number; qty: number; equipped_slot: string | null }[];

  let left = qty;
  for (const row of rows) {
    if (left <= 0) break;
    const take = Math.min(row.qty, left);
    removeItem(db, row.id, take);
    left -= take;
  }
}

export function describeActiveJob(
  db: Database.Database,
  recipes: Recipe[],
  now: number = Date.now(),
): ActiveCraftJob | null {
  const row = getActiveCraftJob(db);
  if (!row) return null;
  const recipe = getRecipe(row.recipeId, recipes);
  const finish = Date.parse(row.finishesAt);
  const remainingMs = Number.isFinite(finish) ? Math.max(0, finish - now) : 0;
  return {
    id: row.id,
    recipeId: row.recipeId,
    nameKey: recipe?.nameKey ?? `recipe.${row.recipeId}.name`,
    output: row.output,
    startedAt: row.startedAt,
    finishesAt: row.finishesAt,
    remainingMs,
    ready: remainingMs === 0,
  };
}

function jobFromRow(
  row: CraftJobRow,
  recipes: Recipe[],
  now: number,
): ActiveCraftJob {
  const recipe = getRecipe(row.recipeId, recipes);
  const finish = Date.parse(row.finishesAt);
  const remainingMs = Number.isFinite(finish) ? Math.max(0, finish - now) : 0;
  return {
    id: row.id,
    recipeId: row.recipeId,
    nameKey: recipe?.nameKey ?? `recipe.${row.recipeId}.name`,
    output: row.output,
    startedAt: row.startedAt,
    finishesAt: row.finishesAt,
    remainingMs,
    ready: remainingMs === 0,
  };
}

/**
 * v1.88: the hard ceiling for one batch request. Materials and backpack cells
 * are the real limit; this only stops a pathological payload.
 */
export const MAX_CRAFT_BATCH = 500;

/**
 * v1.88: how many copies of an instant recipe the current backpack can pay for.
 * A one-use blueprint is capped by the scroll stack, a timed recipe by the one
 * active job slot, so those two always answer 1 at most.
 */
export function craftableTimes(
  recipe: Recipe,
  inventory: InventoryRow[],
  items: Item[],
  known: boolean,
): number {
  if (recipe.craftTime > 0) return 1;
  let times = MAX_CRAFT_BATCH;
  for (const input of recipe.inputs) {
    times = Math.min(times, Math.floor(countItem(inventory, input.itemId) / input.qty));
  }
  if (!known) {
    // Every copy of a scroll recipe burns one scroll.
    const scrollId = findRecipeScroll(inventory, items, recipe.id);
    const held = scrollId ? countItem(inventory, scrollId) : 0;
    times = Math.min(times, held);
  }
  return Math.max(0, times);
}

/**
 * Validates and starts a craft. Instant recipes change the inventory in the
 * same transaction; timed recipes consume inputs and create one active job.
 * `qty` (v1.88) repeats an instant recipe up to the materials the backpack
 * holds; a timed recipe always produces a single job.
 */
export function craft(
  db: Database.Database,
  character: Character,
  recipeId: string,
  recipes: Recipe[],
  options: {
    world?: WorldFile;
    now?: number;
    items?: Item[];
    quests?: Quest[];
    cookingConfig?: SkillConfig;
    skillGrowthMult?: number;
    qty?: number;
    progression?: CraftProgressionDeps;
  } = {},
): CraftResult {
  const recipe = getRecipe(recipeId, recipes);
  if (!recipe) return { ok: false, error: 'not_found' };
  ensureStarterRecipes(db, recipes);
  ensureCookingRecipes(db, recipes);

  const inventoryBefore = getInventory(db);
  const known = getKnownRecipeIds(db).has(recipe.id);
  const scrollItemId = known
    ? null
    : findRecipeScroll(inventoryBefore, options.items ?? [], recipe.id);
  const check = canCraft(
    db,
    character,
    recipe,
    inventoryBefore,
    options.world,
    options.items ?? [],
  );
  if (!check.ok) {
    return { ok: false, error: check.error, ...(check.missing ? { missing: check.missing } : {}) };
  }

  const now = options.now ?? Date.now();
  const requested =
    Number.isInteger(options.qty) && (options.qty ?? 1) > 1
      ? Math.min(options.qty as number, MAX_CRAFT_BATCH)
      : 1;
  // A timed recipe owns exactly one job slot, so only instant recipes batch.
  const times =
    recipe.craftTime > 0
      ? 1
      : Math.max(
          1,
          Math.min(requested, craftableTimes(recipe, inventoryBefore, options.items ?? [], known)),
        );

  let jobRow: CraftJobRow | null = null;
  let made = 0;
  /** @type {'inventory_full' | 'needs_backpack' | null} */
  let capacityError: 'inventory_full' | 'needs_backpack' | null = null;
  try {
    jobRow = db.transaction((): CraftJobRow | null => {
      const copies = recipe.craftTime > 0 ? 1 : times;
      // A one-use scroll is spent before the ingredients, so a failed ingredient
      // check can never burn it (the check above already passed).
      if (scrollItemId) consumeItem(db, scrollItemId, copies);
      for (const input of recipe.inputs) {
        consumeItem(db, input.itemId, input.qty * copies);
      }
      // Check after consuming: emptying a stack can free the cell the output
      // needs. A throw rolls the transaction back, so inputs are not lost.
      // v1.88: `canFitEntries` already spends one cell per unique copy, so a
      // single aggregate check is exact for both a stack batch and a gear batch.
      const outQty = recipe.output.qty * copies;
      const fit = canFitEntries(
        db,
        [{ itemId: recipe.output.itemId, qty: outQty }],
        options.items ?? [],
      );
      if (!fit.ok) throw new CapacityError(fit.error);
      if (recipe.craftTime > 0) {
        return insertCraftJob(db, {
          recipeId: recipe.id,
          startedAt: new Date(now).toISOString(),
          finishesAt: new Date(now + recipe.craftTime * 1000).toISOString(),
          output: recipe.output,
        });
      }
      const output = options.items?.find((item) => item.id === recipe.output.itemId);
      addItem(
        db,
        recipe.output.itemId,
        outQty,
        null,
        options.quests ?? [],
        output?.type === 'weapon' || output?.type === 'armor' || output?.type === 'backpack',
      );
      made = copies;
      return null;
    })();
  } catch (error) {
    if (error instanceof CapacityError) {
      return { ok: false, error: error.code };
    }
    throw error;
  }

  if (!jobRow && isCookingRecipe(recipe)) {
    // v1.88: a batch trains the cooking skill once per dish actually made.
    for (let step = 0; step < made; step += 1) {
      incrementSkill(
        db,
        'cooking',
        options.cookingConfig ?? DEFAULT_COOKING_CONFIG,
        options.skillGrowthMult ?? 1,
      );
    }
    ensureCookingRecipes(db, recipes);
  }
  // v1.99.1: instant craft XP — per item actually made. A timed job grants its
  // XP at claim, so an abandoned job never pays.
  const xp =
    jobRow || !check.ok ? null : grantCraftXp(db, recipe, made, options.progression);
  const updated = getCharacterRow(db) ?? character;
  const inventory = getInventory(db);
  if (jobRow) {
    return { ok: true, mode: 'job', character: updated, inventory, job: jobFromRow(jobRow, recipes, now) };
  }
  return {
    ok: true,
    mode: 'instant',
    character: updated,
    inventory,
    output: recipe.output,
    crafted: made,
    ...(xp ? { xpGained: xp.xpGained, levelUp: xp.levelUp, newLevel: xp.newLevel } : {}),
  };
}

/**
 * Adds the output of a finished job to the inventory. A job that is still
 * running returns `not_ready` with the remaining milliseconds.
 */
export function claimCraft(
  db: Database.Database,
  recipes: Recipe[],
  now: number = Date.now(),
  items: Item[] = [],
  quests: Quest[] = [],
  cookingOptions?: { config?: SkillConfig; growthMult?: number },
  progression?: CraftProgressionDeps,
): ClaimResult {
  const row = getActiveCraftJob(db);
  if (!row) return { ok: false, error: 'no_job' };

  const recipe = getRecipe(row.recipeId, recipes);
  if (!recipe || !row.output.itemId || row.output.qty <= 0) {
    return { ok: false, error: 'not_found' };
  }

  const finish = Date.parse(row.finishesAt);
  if (Number.isFinite(finish) && now < finish) {
    return { ok: false, error: 'not_ready', remainingMs: finish - now };
  }

  const output = items.find((item) => item.id === row.output.itemId);
  const fit = canFitEntries(
    db,
    [{ itemId: row.output.itemId, qty: row.output.qty }],
    items,
  );
  if (!fit.ok) return { ok: false, error: fit.error };
  const apply = db.transaction(() => {
    addItem(
      db,
      row.output.itemId,
      row.output.qty,
      null,
      quests,
      output?.type === 'weapon' || output?.type === 'armor' || output?.type === 'backpack',
    );
    markCraftJobClaimed(db, row.id, new Date(now).toISOString());
  });
  apply();
  // v1.99.1: timed craft pays its XP when the finished item is picked up.
  const xp = grantCraftXp(db, recipe, 1, progression);
  if (isCookingRecipe(recipe)) {
    incrementSkill(
      db,
      'cooking',
      cookingOptions?.config ?? DEFAULT_COOKING_CONFIG,
      cookingOptions?.growthMult ?? 1,
    );
    ensureCookingRecipes(db, recipes);
  }

  return {
    ok: true,
    character: getCharacterRow(db)!,
    inventory: getInventory(db),
    output: row.output,
    jobId: row.id,
    ...(xp ? { xpGained: xp.xpGained, levelUp: xp.levelUp, newLevel: xp.newLevel } : {}),
  };
}

/** Learns a recipe at the workshop. The price comes from the training catalog. */
export function learnRecipe(
  db: Database.Database,
  character: Character,
  recipe: Recipe,
  price: number,
): LearnResult {
  if (getKnownRecipeIds(db).has(recipe.id)) {
    return { ok: false, error: 'already_known' };
  }
  if (character.level < recipe.requirements.level) {
    return { ok: false, error: 'level' };
  }
  const requiredProfession = recipe.requirements.profession;
  if (requiredProfession !== undefined && character.profession !== requiredProfession) {
    return { ok: false, error: 'profession' };
  }
  if (character.money < price) {
    return { ok: false, error: 'not_enough_money' };
  }

  const apply = db.transaction(() => {
    updateCharacter(db, { id: character.id, money: character.money - price });
    insertKnownRecipe(db, recipe.id);
  });
  apply();

  return {
    ok: true,
    character: getCharacterRow(db)!,
    recipeId: recipe.id,
  };
}
