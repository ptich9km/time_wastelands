// v0.5-fix: active psi abilities. Only the psionik profession gets them for now;
// starter abilities for other characters will be unlocked later with a psi
// helmet item.

import type { FastifyInstance } from 'fastify';
import { getActiveBattleForParticipant } from '../db/battle-repo';
import { getCharacter } from '../game/entities/character';
import { psiMaxFor } from '../game/entities/psi';

export async function abilityRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/abilities', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(404).send({ error: 'no_character' });
    const available =
      character.profession === 'psionik' || character.psi_awakened === 1;
    const battle = getActiveBattleForParticipant(app.db, character.id);
    const player = battle?.participants.find(
      (p) => p.kind === 'player' && p.refId === String(character.id),
    );
    return {
      available,
      psi: player?.psi ?? character.psi_current,
      psiMax: player?.psiMax ?? psiMaxFor(character),
      cooldowns: player?.abilityCooldowns ?? {},
      abilities: app.gameData.abilities.abilities.map((ability) => ({
        ...ability,
        available,
      })),
    };
  });
}
