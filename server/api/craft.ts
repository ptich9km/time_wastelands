// v0.2-C6a: crafting REST API — the recipe list with per-recipe availability
// and the craft action. The workbench UI is v0.2-C6b.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getInventory } from '../db/inventory-repo';
import { canCraft, craft, getAllRecipes } from '../game/entities/craft';

export async function craftRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/craft', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const inventory = getInventory(app.db);

    return {
      recipes: getAllRecipes(app.gameData.recipes.recipes).map((recipe) => {
        const check = canCraft(
          app.db,
          character,
          recipe,
          inventory,
          app.gameData.world,
        );
        return {
          recipeId: recipe.id,
          nameKey: recipe.nameKey,
          descriptionKey: recipe.descriptionKey,
          requirements: recipe.requirements,
          inputs: recipe.inputs,
          output: recipe.output,
          canCraft: check.ok,
          ...(check.ok
            ? {}
            : { error: check.error, ...(check.missing ? { missing: check.missing } : {}) }),
        };
      }),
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
    });
    if (!result.ok) {
      return reply.status(400).send({
        error: result.error,
        ...(result.missing ? { missing: result.missing } : {}),
      });
    }
    return {
      character: result.character,
      inventory: result.inventory,
      output: result.output,
    };
  });
}
