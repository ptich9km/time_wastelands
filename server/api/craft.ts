// v0.2-C6a: crafting REST API — the learned recipe list with per-recipe
// availability, the craft action and (v0.3) the active job claim.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getInventory } from '../db/inventory-repo';
import { getKnownRecipeIds } from '../db/craft-repo';
import {
  canCraft,
  claimCraft,
  craft,
  describeActiveJob,
  ensureStarterRecipes,
  getAllRecipes,
  getHeldRecipeIds,
} from '../game/entities/craft';

export async function craftRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/craft', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const recipes = app.gameData.recipes.recipes;
    ensureStarterRecipes(app.db, recipes);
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
            canCraft: check.ok,
            ...(check.ok
              ? {}
              : { error: check.error, ...(check.missing ? { missing: check.missing } : {}) }),
          };
        }),
      knownRecipeIds: [...known],
      activeJob,
      items: itemDefs,
      // v0.9: the workbench groups armor recipes by set and shows the 3/4/5
      // tier preview in a tooltip. The client needs the class tier table.
      armorSets: app.gameData.armorSets,
    };
  });

  app.post<{ Body: unknown }>('/api/craft', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { recipeId?: unknown };
    const recipeId = typeof body.recipeId === 'string' ? body.recipeId : '';

    const result = craft(app.db, character, recipeId, app.gameData.recipes.recipes, {
      world: app.gameData.world,
      items: app.gameData.items.items,
      quests: app.gameData.quests.quests,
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
      ...(result.mode === 'instant' ? { output: result.output } : { job: result.job }),
    };
  });

  app.post('/api/craft/claim', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const result = claimCraft(
      app.db,
      app.gameData.recipes.recipes,
      Date.now(),
      app.gameData.items.items,
      app.gameData.quests.quests,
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
    };
  });
}
