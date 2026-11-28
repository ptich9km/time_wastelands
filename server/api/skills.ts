// v0.2-B3/B4: read-only skills API (5 weapon skills + armor + medicine).

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getAllSkills } from '../game/entities/skills';

export async function skillRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/skills', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    return { skills: getAllSkills(app.db) };
  });
}
