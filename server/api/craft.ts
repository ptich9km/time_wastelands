// v0.2-C6a: crafting REST API — the learned recipe list with per-recipe
// availability, the craft action and (v0.3) the active job claim.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getInventory } from '../db/inventory-repo';
import { getKnownRecipeIds } from '../db/craft-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import type { CraftProgressionDeps } from '../game/entities/craft';
import { cookingSummary, ensureCookingRecipes } from '../game/entities/cooking';
import {
  canCraft,
  claimCraft,
  craft,
  craftableTimes,
  describeActiveJob,
  ensureStarterRecipes,
  getAllRecipes,
  getHeldRecipeIds,
  isWorkshopLocation,
  learnRecipe,
  MAX_CRAFT_BATCH,
} from '../game/entities/craft';

/**
 * Workshop training catalog for the current character: every offer with the
 * same `known`/`canBuy`/`error` contract the NPC trainers used to return, plus
 * the output definition so the tab can show what the recipe makes.
 */
function trainingCatalog(app: FastifyInstance): unknown[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  const known = getKnownRecipeIds(app.db);
  const itemsById = new Map(app.gameData.items.items.map((item) => [item.id, item]));
  const inWorkshop = isWorkshopLocation(app.gameData.world, character.location_id);
  return (app.gameData.training?.offers ?? []).map((offer) => {
    const recipe = app.gameData.recipes.recipes.find((r) => r.id === offer.recipeId);
    const isKnown = known.has(offer.recipeId);
    const levelOk = recipe ? character.level >= recipe.requirements.level : false;
    const professionOk = recipe
      ? recipe.requirements.profession === undefined ||
        character.profession === recipe.requirements.profession
      : false;
    const moneyOk = character.money >= offer.price;

    let error: string | undefined;
    if (!recipe) error = 'not_found';
    else if (!inWorkshop) error = 'not_in_city';
    else if (isKnown) error = 'already_known';
    else if (!levelOk) error = 'level';
    else if (!professionOk) error = 'profession';
    else if (!moneyOk) error = 'not_enough_money';

    const output = recipe ? itemsById.get(recipe.output.itemId) : undefined;
    return {
      recipeId: offer.recipeId,
      nameKey: recipe?.nameKey ?? `recipe.${offer.recipeId}.name`,
      descriptionKey: recipe?.descriptionKey ?? `recipe.${offer.recipeId}.desc`,
      price: offer.price,
      requirements: recipe?.requirements ?? { level: 1 },
      output: recipe
        ? {
            itemId: recipe.output.itemId,
            qty: recipe.output.qty,
            nameKey: output?.nameKey ?? `item.${recipe.output.itemId}.name`,
            ...(output?.iconImage ? { iconImage: output.iconImage } : {}),
            ...(output?.icon ? { icon: output.icon } : {}),
            type: output?.type ?? 'misc',
          }
        : null,
      known: isKnown,
      canBuy: error === undefined,
      ...(error ? { error } : {}),
    };
  });
}

export async function craftRoutes(app: FastifyInstance): Promise<void> {
  // v1.99.1: crafting grants character XP; the level-up loop needs the same
  // progression deps quests and missions use.
  const progressionDeps = (): CraftProgressionDeps => ({
    levelTable: app.gameData.levelTable,
    xpConfig: app.gameData.battleConfig.xp,
    perkBonuses: getCharacterPerkBonuses(app.db, app.gameData.perks?.perks ?? []),
    professionBonuses: getCharacterProfessionBonuses(
      app.db,
      app.gameData.professions.professions,
    ),
  });

  // v1.99.3: blueprint index for hover tooltips everywhere outside the
  // workbench (recipe scrolls in the backpack, loot, shops). One small payload
  // with i18n keys only — the client resolves names with its own dictionary.
  app.get('/api/craft/blueprints', async () => {
    const itemsById = new Map(app.gameData.items.items.map((item) => [item.id, item]));
    return {
      recipes: app.gameData.recipes.recipes.map((recipe) => {
        const output = itemsById.get(recipe.output.itemId);
        return {
          recipeId: recipe.id,
          level: recipe.requirements.level ?? 1,
          profession: recipe.requirements.profession,
          inputs: recipe.inputs.map((input) => {
            const inputItem = itemsById.get(input.itemId);
            return {
              qty: input.qty,
              nameKey: inputItem?.nameKey ?? `item.${input.itemId}.name`,
            };
          }),
          output: {
            itemId: recipe.output.itemId,
            qty: recipe.output.qty,
            nameKey: output?.nameKey ?? `item.${recipe.output.itemId}.name`,
            type: output?.type ?? 'misc',
            weaponCategory: (output as { weaponCategory?: string } | undefined)?.weaponCategory,
          },
        };
      }),
    };
  });

  app.get('/api/craft', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const recipes = app.gameData.recipes.recipes;
    ensureStarterRecipes(app.db, recipes);
    ensureCookingRecipes(app.db, recipes);
    const known = getKnownRecipeIds(app.db);
    const inventory = getInventory(app.db);
    const held = getHeldRecipeIds(inventory, app.gameData.items.items);
    const activeJob = describeActiveJob(app.db, recipes);
    const visible = getAllRecipes(recipes).filter(
      (recipe) => known.has(recipe.id) || held.has(recipe.id),
    );
    // v0.4: the workbench used to hardcode emoji and never showed sprite icons.
    // Ship the item definitions for the visible recipes so the client can use
    // `iconImage` for both inputs and outputs.
    const usedItemIds = new Set<string>();
    for (const recipe of visible) {
      for (const input of recipe.inputs) usedItemIds.add(input.itemId);
      usedItemIds.add(recipe.output.itemId);
    }
    // A one-use blueprint is consumed when its timed job starts, so the recipe
    // itself leaves `visible`. Keep the job's output definition in the payload
    // so the workbench can show what is being produced and its icon.
    if (activeJob?.output?.itemId) usedItemIds.add(activeJob.output.itemId);
    // v0.6: the workbench needs the full output definition to explain what the
    // recipe actually produces (item level, damage, armour coverage, set, ...).
    const itemDefs = app.gameData.items.items.filter((item) => usedItemIds.has(item.id));

    return {
      recipes: visible
        .map((recipe) => {
          const check = canCraft(
            app.db,
            character,
            recipe,
            inventory,
            app.gameData.world,
            app.gameData.items.items,
          );
          return {
            recipeId: recipe.id,
            nameKey: recipe.nameKey,
            descriptionKey: recipe.descriptionKey,
            requirements: recipe.requirements,
            inputs: recipe.inputs,
            output: recipe.output,
            craftTime: recipe.craftTime,
            oneShot: !known.has(recipe.id) && held.has(recipe.id),
            // v1.88: how many copies the backpack can pay for right now, so the
            // workbench can offer "make everything" instead of 140 clicks.
            maxBatch: check.ok
              ? craftableTimes(recipe, inventory, app.gameData.items.items, known.has(recipe.id))
              : 0,
            canCraft: check.ok,
            ...(check.ok
              ? {}
              : { error: check.error, ...(check.missing ? { missing: check.missing } : {}) }),
          };
        }),
      knownRecipeIds: [...known],
      activeJob,
      items: itemDefs,
      // v0.26: recipe learning moved from the NPC dialog into this tab.
      training: trainingCatalog(app),
      // v0.9: the workbench groups armor recipes by set and shows the 3/4/5
      // tier preview in a tooltip. The client needs the class tier table.
      armorSets: app.gameData.armorSets,
      // v0.70: cooking skill progress and the next recipe unlocked by rank.
      cooking: cookingSummary(
        app.db,
        character.level,
        recipes,
        app.gameData.battleConfig?.skills?.cooking,
      ),
    };
  });

  app.post<{ Body: unknown }>('/api/craft', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { recipeId?: unknown; qty?: unknown };
    const recipeId = typeof body.recipeId === 'string' ? body.recipeId : '';
    // v1.88: an optional batch size. Anything non-numeric or below one stays the
    // old single craft; the entity clamps it to what the materials can pay for.
    const qty = Number.isInteger(body.qty) ? Math.min(Math.max(body.qty as number, 1), MAX_CRAFT_BATCH) : 1;

    const growthMult = getCharacterPerkBonuses(
      app.db,
      app.gameData.perks?.perks ?? [],
    ).skillGrowthMult;
    const result = craft(app.db, character, recipeId, app.gameData.recipes.recipes, {
      world: app.gameData.world,
      items: app.gameData.items.items,
      quests: app.gameData.quests.quests,
      cookingConfig: app.gameData.battleConfig?.skills?.cooking,
      skillGrowthMult: growthMult,
      qty,
      progression: progressionDeps(),
    });
    if (!result.ok) {
      return reply.status(400).send({
        error: result.error,
        ...(result.missing ? { missing: result.missing } : {}),
      });
    }
    return {
      mode: result.mode,
      character: result.character,
      inventory: result.inventory,
      ...(result.mode === 'instant'
        ? {
            output: result.output,
            crafted: result.crafted,
            requested: qty,
            ...(result.xpGained !== undefined
              ? { xpGained: result.xpGained, levelUp: result.levelUp, newLevel: result.newLevel }
              : {}),
          }
        : { job: result.job, crafted: 1, requested: qty }),
    };
  });

  app.post('/api/craft/claim', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const growthMult = getCharacterPerkBonuses(
      app.db,
      app.gameData.perks?.perks ?? [],
    ).skillGrowthMult;
    const result = claimCraft(
      app.db,
      app.gameData.recipes.recipes,
      Date.now(),
      app.gameData.items.items,
      app.gameData.quests.quests,
      { config: app.gameData.battleConfig?.skills?.cooking, growthMult },
      progressionDeps(),
    );
    if (!result.ok) {
      return reply.status(400).send({
        error: result.error,
        ...(result.remainingMs !== undefined ? { remainingMs: result.remainingMs } : {}),
      });
    }
    return {
      character: result.character,
      inventory: result.inventory,
      output: result.output,
      jobId: result.jobId,
      ...(result.xpGained !== undefined
        ? { xpGained: result.xpGained, levelUp: result.levelUp, newLevel: result.newLevel }
        : {}),
    };
  });

  // v0.26: recipe learning at the workshop (was POST /api/npc/:id/train).
  app.post<{ Body: unknown }>('/api/craft/train', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { recipeId?: unknown };
    const recipeId = typeof body.recipeId === 'string' ? body.recipeId : '';
    const offer = (app.gameData.training?.offers ?? []).find(
      (entry) => entry.recipeId === recipeId,
    );
    if (!offer) {
      return reply.status(404).send({ error: 'not_found' });
    }
    if (!isWorkshopLocation(app.gameData.world, character.location_id)) {
      return reply.status(400).send({ error: 'not_in_city' });
    }
    const recipe = app.gameData.recipes.recipes.find((entry) => entry.id === recipeId);
    if (!recipe) {
      return reply.status(404).send({ error: 'not_found' });
    }

    const result = learnRecipe(app.db, character, recipe, offer.price);
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    return {
      character: result.character,
      recipeId: result.recipeId,
      knownRecipeIds: [...getKnownRecipeIds(app.db)],
    };
  });
}
