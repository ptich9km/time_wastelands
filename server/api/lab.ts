// v0.98: Integral research laboratory shop tab.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getGuild, getFactionStates } from '../game/entities/faction';
import { getReputation } from '../db/faction-repo';
import { getInventory } from '../db/inventory-repo';
import { getFrontTokens } from '../game/entities/faction-front';
import {
  labBlueprintBuy,
  labBlueprintOffers,
} from '../game/entities/lab-blueprints';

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

function serializeLabBlueprints(app: FastifyInstance): unknown[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  return labBlueprintOffers(app.gameData).map((offer) => {
    const scroll = app.gameData.items.items.find((item) => item.id === offer.itemId);
    const weapon = app.gameData.items.items.find((item) => item.id === offer.weaponId);
    const weaponRequirements = weapon && 'requirements' in weapon ? weapon.requirements : undefined;
    const guild = getGuild(offer.guildId);
    const standing = getReputation(app.db, offer.guildId);
    const location = app.gameData.world.locations.find(
      (entry) => entry.id === character.location_id,
    );

    const ownedTokens = getFrontTokens(app.db)[offer.guildId] ?? 0;
    let reason: string | undefined;
    if (location?.type !== 'city') reason = 'not_in_city';
    else if (standing < offer.reputation) reason = 'reputation';
    else if (ownedTokens < offer.tokenPrice) reason = 'not_enough_tokens';

    return {
      itemId: offer.itemId,
      recipeId: offer.recipeId,
      weaponId: offer.weaponId,
      tier: offer.tier,
      tokenPrice: offer.tokenPrice,
      guildId: offer.guildId,
      guildNameKey: guild?.nameKey ?? `faction.${offer.guildId}.name`,
      guildIcon: guild?.icon ?? '🎓',
      reputation: offer.reputation,
      series: offer.series,
      nameKey: scroll?.nameKey ?? `item.${offer.itemId}.name`,
      weaponNameKey: weapon?.nameKey ?? `item.${offer.weaponId}.name`,
      outputNameKey: weapon?.nameKey ?? `item.${offer.weaponId}.name`,
      outputIconImage: weapon?.iconImage,
      type: weapon?.type ?? null,
      ...(weaponRequirements ? { requirements: weaponRequirements } : {}),
      requiredLevel: weaponRequirements?.level ?? offer.tier,
      materials: blueprintMaterials(app, offer.recipeId),
      ...(scroll?.iconImage ? { iconImage: scroll.iconImage } : {}),
      ...(weapon?.iconImage ? { weaponIconImage: weapon.iconImage } : {}),
      ...(weapon && weapon.type === 'weapon'
        ? {
            weaponCategory: weapon.weaponCategory,
            ammoType: weapon.ammoType ?? null,
            damage: weapon.damage,
            burst: weapon.burst,
            pellets: weapon.pellets ?? 1,
            range: weapon.range,
            apCost: weapon.apCost,
            tags: weapon.tags,
          }
        : {}),
      standing,
      ownedTokens,
      canBuy: reason === undefined,
      ...(reason ? { reason } : {}),
    };
  });
}

export async function labRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/lab', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return {
      money: character.money,
      frontTokens: getFrontTokens(app.db),
      tokens: Object.fromEntries(
        getFactionStates(app.db)
          .filter((faction) => faction.kind === 'guild')
          .map((faction) => [faction.id, getFrontTokens(app.db)[faction.id] ?? 0]),
      ),
      guilds: getFactionStates(app.db).filter((faction) => faction.kind === 'guild'),
      blueprints: serializeLabBlueprints(app),
    };
  });

  app.post<{ Body: unknown }>('/api/lab/blueprints/buy', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { itemId?: unknown };
    const itemId = typeof body.itemId === 'string' ? body.itemId : '';
    const result = labBlueprintBuy(app.db, app.gameData, itemId);
    if (!result.ok) {
      const status = result.error === 'not_found' ? 404 : 400;
      return reply.status(status).send({ error: result.error });
    }
    return {
      itemId: result.offer.itemId,
      money: result.money,
      tokens: Object.fromEntries(
        getFactionStates(app.db)
          .filter((faction) => faction.kind === 'guild')
          .map((faction) => [faction.id, result.tokens[faction.id] ?? 0]),
      ),
      character: getCharacter(app.db),
      inventory: getInventory(app.db),
      guilds: getFactionStates(app.db).filter((faction) => faction.kind === 'guild'),
      blueprints: serializeLabBlueprints(app),
    };
  });
}
