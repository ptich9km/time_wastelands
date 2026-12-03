// v0.5: attacking a faction patrol met on the road. The battle is a normal
// battle against a faction patrol mob; reputation is settled immediately.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { REPUTATION_MAX, getMembership, setMembership } from '../db/faction-repo';
import { buildBattleState } from '../game/battle/start';
import { createBattle, getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getActiveMissionRun } from '../game/entities/mission';
import {
  FACTIONS,
  findRoadEncounterNpc,
  getFaction,
  getFactionStates,
  getPatrolMob,
} from '../game/entities/faction';
import type { Lang } from '../i18n';

export async function factionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/faction', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    return {
      membership: getMembership(app.db),
      factions: getFactionStates(app.db),
      reputationMax: REPUTATION_MAX,
      available: FACTIONS.map((faction) => ({
        id: faction.id,
        nameKey: faction.nameKey,
        icon: faction.icon,
        allyId: faction.allyId,
        defaultWeaponId: faction.defaultWeaponId,
      })),
    };
  });

  app.post<{ Body: unknown }>('/api/faction/join', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const body = (req.body ?? {}) as { factionId?: unknown };
    const factionId = typeof body.factionId === 'string' ? body.factionId : '';
    if (!getFaction(factionId)) return reply.status(400).send({ error: 'unknown_faction' });
    if (getMembership(app.db)) return reply.status(400).send({ error: 'already_member' });
    setMembership(app.db, factionId);
    return {
      character: getCharacter(app.db),
      factions: getFactionStates(app.db),
      membership: factionId,
      reputationMax: REPUTATION_MAX,
    };
  });

  app.post('/api/faction/leave', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    setMembership(app.db, null);
    return {
      character: getCharacter(app.db),
      factions: getFactionStates(app.db),
      membership: null,
      reputationMax: REPUTATION_MAX,
    };
  });
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/faction/attack',
    async (req, reply) => {
      const body = (req.body ?? {}) as { npcId?: unknown; lang?: unknown };
      const npcId = typeof body.npcId === 'string' ? body.npcId : '';
      const entry = findRoadEncounterNpc(npcId);
      if (!entry) return reply.status(404).send({ error: 'not_found' });

      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      if (getActiveMissionRun(app.db)) {
        return reply.status(400).send({ error: 'active_mission_run' });
      }
      if (getActiveBattleForParticipant(app.db, character.id)) {
        return reply.status(409).send({ error: 'battle_already_active' });
      }

      const mob = getPatrolMob(entry.npc.mobId);
      if (!mob) return reply.status(404).send({ error: 'not_found' });

      const lang: Lang = (body.lang ?? req.query.lang) === 'en' ? 'en' : 'ru';
      const battle = buildBattleState(
        app.db,
        app.gameData.world,
        character,
        [mob],
        lang,
        app.gameData.items.items,
        [],
        app.gameData.battleConfig,
        getCharacterPerkBonuses(app.db, app.gameData.perks.perks).initiativeBonusFlat,
        [],
        undefined,
        undefined,
        undefined,
        app.gameData.armorSets?.sets ?? [],
      );
      // Reputation is settled by service.ts after a victory, not on start.
      battle.context.factionVictimId = entry.faction.id;
      createBattle(app.db, battle);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: entry.faction.id,
      });
    },
  );
}
