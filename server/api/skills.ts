// v0.2-B3/B4: read-only skills API (5 weapon skills + armor + medicine).

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getAllSkills, getSkillsView } from '../game/entities/skills';

export async function skillRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/skills', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    // v0.5-fix: the payload carries the resolved bonus (accuracy points, armor,
    // HP) so the UI shows the effect instead of the raw 0..100 counter. Partial
    // test fixtures decorate only `world`; fall back to the raw rows there.
    const battle = app.gameData.battleConfig;
    return {
      skills: battle
        ? getSkillsView(app.db, character.level, battle.skills)
        : getAllSkills(app.db),
    };
  });
}
