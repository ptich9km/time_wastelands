// v0.5: attacking a faction patrol met on the road. The battle is a normal
// battle against a faction patrol mob; reputation is settled immediately.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { buildBattleState } from '../game/battle/start';
import { createBattle, getActiveBattleForCharacter } from '../db/battle-repo';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import {
  findRoadEncounterNpc,
  getPatrolMob,
  recordFactionAttack,
} from '../game/entities/faction';
import type { Lang } from '../i18n';

export async function factionRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: unknown; Querystring: { lang?: string } }>(
    '/api/faction/attack',
    async (req, reply) => {
      const body = (req.body ?? {}) as { npcId?: unknown; lang?: unknown };
      const npcId = typeof body.npcId === 'string' ? body.npcId : '';
      const entry = findRoadEncounterNpc(npcId);
      if (!entry) return reply.status(404).send({ error: 'not_found' });

      const character = getCharacter(app.db);
      if (!character) return reply.status(404).send({ error: 'no_character' });
      if (getActiveBattleForCharacter(app.db)) {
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
      );
      createBattle(app.db, battle);
      const attack = recordFactionAttack(app.db, entry.faction.id);
      return reply.status(201).send({
        battleId: battle.id,
        factionId: entry.faction.id,
        reputation: attack.reputation,
        completedContracts: attack.completedContracts,
      });
    },
  );
}
