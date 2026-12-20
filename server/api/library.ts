// v1.51: city library shop tab — one-use recipes for level 1-6 weapons/armor.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getInventory } from '../db/inventory-repo';
import {
  libraryBlueprintBuy,
  libraryBlueprintOffers,
} from '../game/entities/library-blueprints';

function blueprintMaterials(app: FastifyInstance, recipeId: string) {
  const recipe = app.gameData.recipes.recipes.find((row) => row.id === recipeId);
  if (!recipe) return [];
  return recipe.inputs.map((input) => {
    const material = app.gameData.items.items.find((item) => item.id === input.itemId);
    return {
      itemId: input.itemId,
      qty: input.qty,
      nameKey: material?.nameKey ?? `item.${input.itemId}.name`,
    };
  });
}

function serializeLibraryBlueprints(app: FastifyInstance): unknown[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  const location = app.gameData.world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  return libraryBlueprintOffers(app.gameData).map((offer) => {
    const scroll = app.gameData.items.items.find((item) => item.id === offer.itemId);
    const output = app.gameData.items.items.find((item) => item.id === offer.outputId);
    const requirements = output && 'requirements' in output ? output.requirements : undefined;

    let reason: string | undefined;
    if (location?.type !== 'city') reason = 'not_in_city';
    else if (character.money < offer.price) reason = 'not_enough_money';

    const base = {
      itemId: offer.itemId,
      recipeId: offer.recipeId,
      outputId: offer.outputId,
      tier: offer.tier,
      price: offer.price,
      nameKey: scroll?.nameKey ?? `item.${offer.itemId}.name`,
      outputNameKey: output?.nameKey ?? `item.${offer.outputId}.name`,
      type: output?.type ?? null,
      ...(requirements ? { requirements } : {}),
      requiredLevel: requirements?.level ?? offer.tier,
      materials: blueprintMaterials(app, offer.recipeId),
      ...(scroll?.iconImage ? { iconImage: scroll.iconImage } : {}),
      ...(output?.iconImage ? { outputIconImage: output.iconImage } : {}),
      canBuy: reason === undefined,
      ...(reason ? { reason } : {}),
    };
    if (output?.type === 'weapon') {
      return {
        ...base,
        weaponCategory: output.weaponCategory,
        ammoType: output.ammoType ?? null,
        damage: output.damage,
        burst: output.burst,
        pellets: output.pellets ?? 1,
        range: output.range,
        apCost: output.apCost,
        tags: output.tags,
      };
    }
    if (output?.type === 'armor') {
      return {
        ...base,
        armor: output.armor,
        energyArmor: output.energyArmor,
        radiationProtection: output.radiationProtection,
        armorLevel: output.level,
        slot: output.slot,
        tags: output.tags,
      };
    }
    return base;
  });
}

export async function libraryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/library', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return {
      money: character.money,
      blueprints: serializeLibraryBlueprints(app),
    };
  });

  app.post<{ Body: unknown }>('/api/library/blueprints/buy', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { itemId?: unknown };
    const itemId = typeof body.itemId === 'string' ? body.itemId : '';
    const result = libraryBlueprintBuy(app.db, app.gameData, itemId);
    if (!result.ok) {
      const status = result.error === 'not_found' ? 404 : 400;
      return reply.status(status).send({ error: result.error });
    }
    return {
      itemId: result.offer.itemId,
      money: result.money,
      character: getCharacter(app.db),
      inventory: getInventory(app.db),
      blueprints: serializeLibraryBlueprints(app),
    };
  });
}
