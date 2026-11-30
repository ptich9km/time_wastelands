// v0.5: player-initiated attack on a generated location actor.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState } from '../game/battle/start';
import { createBattle, getActiveBattleForCharacter } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActor, actorToMob } from '../game/entities/location-actor';
import { recordFactionAttack } from '../game/entities/faction';
import type { Lang } from '../i18n';

export async function actorRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { id: string }; Body: unknown; Querystring: { lang?: string } }>(
    '/api/actors/:id/attack',
    async (req, reply) => {
      const actorId = Number(req.params.id);
      if (!Number.isInteger(actorId) || actorId <= 0) {
        return reply.status(404).send({ error: 'not_found' });
      }
      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      const actor = getActor(app.db, actorId);
      if (!actor || actor.status !== 'alive') {
        return reply.status(404).send({ error: 'not_found' });
      }
      if (actor.locationId !== character.location_id) {
        return reply.status(400).send({ error: 'not_in_location' });
      }
      if (getActiveBattleForCharacter(app.db)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      const body = (req.body ?? {}) as { lang?: unknown };
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        [actorToMob(actor)],
        lang,
        app.gameData.items.items,
        [],
        app.gameData.battleConfig,
        getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
      );
      createBattle(app.db, battle);
      const attack = recordFactionAttack(app.db, actor.factionId);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: actor.factionId,
        reputation: attack.reputation,
        completedContracts: attack.completedContracts,
      });
    },
  );
}
