// v1.76: per-character achievements. The route lazily evaluates thresholds
// (unlocking + paying rewards) and returns the full catalog with progress.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { evaluateAchievements } from '../game/world/achievements';

export async function achievementsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/achievements', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) return reply.status(400).send({ error: 'no_character' });
    return evaluateAchievements(app.db, app.gameData, character.id);
  });
}
