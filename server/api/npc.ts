// Stage 8: NPC REST API — dialogue lines/rumors and begging.

import type { FastifyInstance } from 'fastify';
import { beggar, getNpcDialog } from '../game/economy/npc';
import { onTalk } from '../game/entities/quest';
import { learnRecipe } from '../game/entities/craft';
import { getCharacter } from '../game/entities/character';
import { getKnownRecipeIds } from '../db/craft-repo';
import { getProfessionRankView } from '../game/entities/profession-rank';
import { getReputation } from '../db/faction-repo';
import type { Character } from '../game/entities/character';
import type { Npc } from '../schemas/npcs';
import type { Lang } from '../i18n';

function resolveLang(query: unknown): Lang {
  const lang = (query as { lang?: unknown } | undefined)?.lang;
  return lang === 'en' ? 'en' : 'ru';
}

function trainingFor(
  app: FastifyInstance,
  npc: Npc,
  character: Character | null,
): unknown[] {
  if (!character) return [];
  const known = getKnownRecipeIds(app.db);
  return npc.training.map((entry) => {
    const recipe = app.gameData.recipes.recipes.find((r) => r.id === entry.recipeId);
    const isKnown = known.has(entry.recipeId);
    const atNpc = character.location_id === npc.locationId;
    const levelOk = recipe ? character.level >= recipe.requirements.level : false;
    const professionOk = recipe
      ? recipe.requirements.profession === undefined ||
        character.profession === recipe.requirements.profession
      : false;
    const moneyOk = character.money >= entry.price;

    let error: string | undefined;
    if (!recipe) error = 'not_found';
    else if (!atNpc) error = 'not_here';
    else if (isKnown) error = 'already_known';
    else if (!levelOk) error = 'level';
    else if (!professionOk) error = 'profession';
    else if (!moneyOk) error = 'not_enough_money';

    return {
      recipeId: entry.recipeId,
      nameKey: recipe?.nameKey ?? `recipe.${entry.recipeId}.name`,
      descriptionKey: recipe?.descriptionKey ?? `recipe.${entry.recipeId}.desc`,
      price: entry.price,
      requirements: recipe?.requirements ?? { level: 1 },
      known: isKnown,
      canBuy: error === undefined,
      ...(error ? { error } : {}),
    };
  });
}

export async function npcRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { npcId: string }; Querystring: { lang?: string } }>(
    '/api/npc/:npcId',
    async (req, reply) => {
      const npc = app.gameData.npcs.npcs.find((n) => n.id === req.params.npcId);
      if (!npc) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const dialog = getNpcDialog(npc, resolveLang(req.query));
      onTalk(app.db, npc.id, app.gameData.quests.quests);
      const character = getCharacter(app.db);
      const isProfessionMaster = Boolean(npc.professionId);
      const sameProfession =
        isProfessionMaster && character?.profession === npc.professionId;
      const rankView = sameProfession
        ? getProfessionRankView(
            app.db,
            npc.professionId ?? null,
            app.gameData.professionRanks,
          )
        : null;
      const isGuildContact = Boolean(npc.guildId);
      return {
        npc: {
          id: npc.id,
          nameKey: npc.nameKey,
          role: npc.role,
          ...(npc.portrait ? { portrait: npc.portrait } : {}),
          line: dialog.line,
          ...(dialog.rumor ? { rumor: dialog.rumor } : {}),
          training: trainingFor(app, npc, character),
          professionId: npc.professionId ?? null,
          isProfessionMaster,
          professionRank: rankView?.rank ?? null,
          professionPoints: rankView?.points ?? null,
          nextRankPoints: rankView?.nextRankPoints ?? null,
          professionRankTitleKey: rankView?.titleKey ?? null,
          guildId: npc.guildId ?? null,
          isGuildContact,
          guildReputation: npc.guildId ? getReputation(app.db, npc.guildId) : null,
        },
      };
    },
  );

  app.post<{ Params: { npcId: string }; Body: unknown }>(
    '/api/npc/:npcId/train',
    async (req, reply) => {
      const npc = app.gameData.npcs.npcs.find((n) => n.id === req.params.npcId);
      if (!npc) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const body = (req.body ?? {}) as { recipeId?: unknown };
      const recipeId = typeof body.recipeId === 'string' ? body.recipeId : '';
      const entry = npc.training.find((t) => t.recipeId === recipeId);
      if (!entry) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const character = getCharacter(app.db);
      if (!character) {
        return reply.status(404).send({ error: 'no_character' });
      }
      if (character.location_id !== npc.locationId) {
        return reply.status(400).send({ error: 'not_here' });
      }
      const recipe = app.gameData.recipes.recipes.find((r) => r.id === recipeId);
      if (!recipe) {
        return reply.status(404).send({ error: 'not_found' });
      }

      const result = learnRecipe(app.db, character, recipe, entry.price);
      if (!result.ok) {
        return reply.status(400).send({ error: result.error });
      }
      return {
        character: result.character,
        recipeId: result.recipeId,
        knownRecipeIds: [...getKnownRecipeIds(app.db)],
      };
    },
  );

  app.post<{ Params: { npcId: string } }>('/api/npc/:npcId/beggar', async (req, reply) => {
    const npc = app.gameData.npcs.npcs.find((n) => n.id === req.params.npcId);
    if (!npc) {
      return reply.status(404).send({ error: 'not_found' });
    }
    const result = beggar(app.db);
    if (!result.ok) {
      const status = result.error === 'no_character' ? 404 : 400;
      return reply.status(status).send({ error: result.error });
    }
    return { character: result.character, received: result.received };
  });
}
