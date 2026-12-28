// v0.21: procedural points of interest. Reading a location materializes them
// (see world/poi.ts); searching one pays loot or starts an ambush battle.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { addItem } from '../db/inventory-repo';
import { getPoi, markPoiSearched } from '../game/world/poi';
import { canFitEntries } from '../game/items/capacity';
import { isUniqueItem } from '../game/items/unique';
import { startBattle } from '../game/battle/service';
import { EVENT_PACK_MAX } from '../game/world/pack-size';
import type { Lang } from '../i18n';

function resolveLang(body: unknown, query: unknown): Lang {
  const fromBody = (body as { lang?: unknown } | undefined)?.lang;
  const fromQuery = (query as { lang?: unknown } | undefined)?.lang;
  return (fromBody ?? fromQuery) === 'en' ? 'en' : 'ru';
}

export async function poiRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/pois/:id/search',
    async (req, reply) => {
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id < 1) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const poi = getPoi(app.db, id, character.id);
      if (
        !poi ||
        poi.status !== 'active' ||
        poi.locationId !== character.location_id
      ) {
        return reply.status(400).send({ error: 'poi_unavailable' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      if (poi.kind === 'cache') {
        const items = new Map(
          app.gameData.items.items.map((item) => [item.id, item]),
        );
        const fit = canFitEntries(app.db, poi.loot, app.gameData.items.items);
        if (!fit.ok) {
          return reply.status(400).send({ error: fit.error });
        }
        for (const entry of poi.loot) {
          addItem(
            app.db,
            entry.itemId,
            entry.qty,
            null,
            [],
            isUniqueItem(items.get(entry.itemId)),
          );
        }
        if (!markPoiSearched(app.db, poi.id, character.id, Date.now(), poi.locationId)) {
          return reply.status(409).send({ error: 'poi_claimed' });
        }
        return {
          outcome: 'cache',
          loot: poi.loot.map((entry) => ({
            itemId: entry.itemId,
            qty: entry.qty,
            nameKey: items.get(entry.itemId)?.nameKey ?? entry.itemId,
          })),
          character: getCharacter(app.db),
        };
      }

      const lang = resolveLang(req.body, req.query);
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: poi.mobIds,
        lang,
        maxMobs: EVENT_PACK_MAX,
        skipLevelCheck: true,
      });
      if (!started.ok) {
        return reply.status(400).send({ error: started.error });
      }
      if (!markPoiSearched(app.db, poi.id, character.id, Date.now(), poi.locationId)) {
        return reply.status(409).send({ error: 'poi_claimed' });
      }
      return {
        outcome: 'ambush',
        battle: started.state,
        battleId: started.state.id,
      };
    },
  );
}
