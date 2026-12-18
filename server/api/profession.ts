// v0.2-B2a: profession REST API — catalog and the one-time choice.
// No selection UI here (that is B2b): the payload is stable for the client.

import type { FastifyInstance } from 'fastify';
import { getCharacter, type Character } from '../game/entities/character';
import { getActiveRun } from '../game/entities/dungeon';
import { getActiveMissionRun } from '../game/entities/mission';
import {
  changeProfession,
  chooseProfession,
  getProfessionChangeCost,
} from '../game/entities/profession';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getProfessionRankView } from '../game/entities/profession-rank';

type ChangeBlockReason =
  | 'not_in_city'
  | 'active_battle'
  | 'active_dungeon_run'
  | 'active_mission_run';

function changeBlockReason(
  app: FastifyInstance,
  character: Character,
): ChangeBlockReason | null {
  const location = app.gameData.world.locations.find(
    (entry) => entry.id === character.location_id,
  );
  if (location?.type !== 'city') return 'not_in_city';
  if (getActiveBattleForParticipant(app.db, character.id)) return 'active_battle';
  if (getActiveRun(app.db)) return 'active_dungeon_run';
  if (getActiveMissionRun(app.db)) return 'active_mission_run';
  return null;
}

export async function professionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/profession', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const professions = app.gameData.professions.professions;
    const abilities = app.gameData.abilities.abilities;
    const abilityFor = (professionId: string) => {
      const own = abilities.find(
        (ability) => ability.source === 'profession' && ability.profession === professionId,
      );
      // Psionik has no single profession ability; show the first psi power as
      // the card's signature icon.
      const picked =
        own ??
        (professionId === 'psionik'
          ? abilities.find((ability) => ability.source === 'psi')
          : undefined);
      return picked
        ? {
            id: picked.id,
            nameKey: picked.nameKey,
            descriptionKey: picked.descriptionKey,
            icon: picked.icon,
            ...(picked.iconImage ? { iconImage: picked.iconImage } : {}),
            costAp: picked.costAp,
            costPsi: picked.costPsi,
            cooldownRounds: picked.cooldownRounds,
            unlockLevel: picked.unlockLevel,
          }
        : null;
    };
    const changeCost = character.profession
      ? getProfessionChangeCost(
          character.level,
          app.gameData.professions.respec,
        )
      : 0;
    return {
      level: character.level,
      available: professions.map((profession) => ({
        professionId: profession.id,
        nameKey: profession.nameKey,
        descriptionKey: profession.descriptionKey,
        minLevel: profession.minLevel,
        effects: profession.effects,
        ability: abilityFor(profession.id),
      })),
      current: character.profession,
      rank: getProfessionRankView(
        app.db,
        character.profession,
        app.gameData.professionRanks,
      ),
      changeCost,
      changeError: character.profession
        ? changeBlockReason(app, character)
        : null,
    };
  });

  app.post<{ Body: unknown }>('/api/profession/choose', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { professionId?: unknown };
    const professionId = typeof body.professionId === 'string' ? body.professionId : '';

    const result = chooseProfession(
      app.db,
      character,
      professionId,
      app.gameData.professions.professions,
      app.gameData.perks.perks,
    );
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }

    return { character: getCharacter(app.db)! };
  });

  app.post<{ Body: unknown }>('/api/profession/change', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const blocked = changeBlockReason(app, character);
    if (blocked) {
      return reply.status(400).send({ error: blocked });
    }
    const body = (req.body ?? {}) as { professionId?: unknown };
    const professionId = typeof body.professionId === 'string' ? body.professionId : '';
    const cost = getProfessionChangeCost(
      character.level,
      app.gameData.professions.respec,
    );

    const result = changeProfession(
      app.db,
      character,
      professionId,
      app.gameData.professions.professions,
      app.gameData.perks.perks,
      cost,
    );
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }

    return {
      character: getCharacter(app.db)!,
      cost,
    };
  });
}
