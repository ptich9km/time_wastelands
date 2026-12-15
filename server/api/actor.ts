// v0.5: player-initiated attack on a generated location actor.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState, FIELD_MAP_SIZE } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActor, actorToMob, rollActorHelpers } from '../game/entities/location-actor';
import { getActiveMissionRun } from '../game/entities/mission';
import {
  applyFactionSupport,
  resolveFactionSupport,
} from '../game/entities/faction-support';
import type { Lang } from '../i18n';
import { isSafeZoneLocation } from '../game/world/safe-zone';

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
      if (isSafeZoneLocation(app.gameData, character.location_id)) {
        return reply.status(400).send({ error: 'safe_zone' });
      }
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      const body = (req.body ?? {}) as { lang?: unknown };
      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      // v0.6: a faction victim can call same-faction mates into the fight.
      const group = [actor, ...rollActorHelpers(app.db, actor)];
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        group.map((entry) => actorToMob(entry, app.gameData.items.items)),
        lang,
        app.gameData.items.items,
        [],
        app.gameData.battleConfig,
        getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
        [],
        undefined,
        undefined,
        undefined,
        app.gameData.armorSets,
        undefined,
        undefined,
        FIELD_MAP_SIZE,
      );
      const support = resolveFactionSupport(app.db, character, {
        locationId: actor.locationId,
        attackerFactionId: actor.factionId === 'neutral' ? null : actor.factionId,
      });
      if (support) applyFactionSupport(battle, support, lang);
      // Reputation is settled by service.ts after a victory, not on start.
      if (actor.factionId !== 'neutral') battle.context.factionVictimId = actor.factionId;
      // v0.89: corsairs are city criminals; defeating them lowers city crime.
      const actorLocation = app.gameData.world.locations.find(
        (entry) => entry.id === actor.locationId,
      );
      if (actor.archetype === 'corsair' && actorLocation?.type === 'city') {
        battle.context.crimeCityId = actor.locationId;
      }
      createBattle(app.db, battle);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: actor.factionId,
      });
    },
  );
}
