// v0.2-B2a: profession REST API — catalog and the one-time choice.
// No selection UI here (that is B2b): the payload is stable for the client.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { chooseProfession } from '../game/entities/profession';

export async function professionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/profession', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const professions = app.gameData.professions.professions;
    return {
      available: professions.map((profession) => ({
        professionId: profession.id,
        nameKey: profession.nameKey,
        descriptionKey: profession.descriptionKey,
        effects: profession.effects,
      })),
      current: character.profession,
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
}
