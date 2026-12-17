// v0.96: server-wide player leaderboard endpoint.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getLeaderboard } from '../game/world/leaderboard';

export async function leaderboardRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { sort?: string } }>('/api/leaderboard', async (req, _reply) => {
    // v0.96: when the server has no player characters the board falls back to
    // the persistent AI world agents; a viewer character is not required.
    const character = getCharacter(app.db);
    const result = getLeaderboard(
      app.db,
      app.gameData,
      req.query.sort,
      character?.id ?? null,
    );
    return result;
  });
}
