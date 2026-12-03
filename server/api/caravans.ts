// v0.6 economy: intercept an expired high-tier shop offer while it is being
// carried away. The fight is a normal battle; sync grants the item on victory.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import { getCaravanForAttack, listCaravansAt } from '../game/economy/caravans';
import { startBattle } from '../game/battle/service';
import type { Lang } from '../i18n';

export async function caravanRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/caravans', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const query = req.query as { locationId?: string };
    const locationId = query.locationId ?? character.location_id;
    return {
      caravans: listCaravansAt(app.db, app.gameData, locationId).map((caravan) => ({
        id: caravan.id,
        itemId: caravan.itemId,
        nameKey: caravan.nameKey,
        locationId: caravan.locationId,
        expiresAt: caravan.expiresAt,
        guards: caravan.mobIds.length,
      })),
    };
  });

  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/caravans/:id/attack',
    async (req, reply) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const caravan = getCaravanForAttack(app.db, id);
      if (!caravan) return reply.status(404).send({ error: 'not_found' });
      if (caravan.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      if (getActiveRun(app.db)) {
        return reply.status(400).send({ error: 'active_dungeon_run' });
      }
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      const body = (req.body ?? {}) as { lang?: unknown };
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const started = startBattle({
        db: app.db,
        gameData: app.gameData,
        character,
        mobIds: caravan.mobIds,
        lang,
        maxMobs: 5,
        requireWeapon: true,
        skipLevelCheck: true,
        caravan: {
          id: caravan.id,
          locationId: caravan.locationId,
          itemId: caravan.itemId,
        },
      });
      if (!started.ok) return reply.status(400).send({ error: started.error });
      return { battleId: started.state.id, battle: started.state };
    },
  );
}
