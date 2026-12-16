// Stage 8: NPC REST API — dialogue lines/rumors and begging.

import type { FastifyInstance } from 'fastify';
import { beggar, getNpcDialog } from '../game/economy/npc';
import { onTalk } from '../game/entities/quest';
import { getCharacter } from '../game/entities/character';
import { getProfessionRankView } from '../game/entities/profession-rank';
import { getReputation } from '../db/faction-repo';
import { getCityProsperityView } from '../game/world/city-prosperity';
import type { Lang } from '../i18n';

function resolveLang(query: unknown): Lang {
  const lang = (query as { lang?: unknown } | undefined)?.lang;
  return lang === 'en' ? 'en' : 'ru';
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
      // v0.90: city helper robots report prosperity and the player's
      // contribution in their dialog, so the full breakdown does not have to
      // live in the main action grid.
      const npcLocation = app.gameData.world.locations.find(
        (entry) => entry.id === npc.locationId,
      );
      const city =
        npc.role === 'robot' && npcLocation?.type === 'city'
          ? getCityProsperityView(app.db, app.gameData, npcLocation)
          : null;
      return {
        npc: {
          id: npc.id,
          nameKey: npc.nameKey,
          role: npc.role,
          ...(npc.portrait ? { portrait: npc.portrait } : {}),
          line: dialog.line,
          ...(dialog.rumor ? { rumor: dialog.rumor } : {}),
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
        ...(city && npcLocation
          ? {
              city,
              cityLocation: {
                id: npcLocation.id,
                nameKey: npcLocation.nameKey,
                isCurrent: character?.location_id === npcLocation.id,
              },
            }
          : {}),
      };
    },
  );

  // v0.26: POST /api/npc/:npcId/train was removed; recipes are learned at the
  // workshop (`POST /api/craft/train`).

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
