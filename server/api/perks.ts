// v0.2-B1a: perk REST API — the perk tree state and taking a perk.
// No UI here (that is B1b): the shape is stable for the client to render later.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getCharacterPerks, getAvailablePerks, takePerk } from '../game/entities/perk';
import { getProfessionBonuses } from '../game/entities/profession';

function serializePerks(app: FastifyInstance, character: NonNullable<ReturnType<typeof getCharacter>>) {
  return getAvailablePerks(app.db, character, app.gameData.perks.perks).map((entry) => ({
    perkId: entry.perk.id,
    nameKey: entry.perk.nameKey,
    descriptionKey: entry.perk.descriptionKey,
    branch: entry.perk.branch,
    tier: entry.perk.tier,
    // v0.2-B1b: the UI card shows the requirements; the shape is additive and
    // does not change the B1a validation contract.
    requirements: entry.perk.requirements,
    isTaken: entry.isTaken,
    canTake: entry.canTake,
    ...(entry.reason ? { reason: entry.reason } : {}),
  }));
}

export async function perkRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/perks', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    return {
      available: serializePerks(app, character),
      takenIds: getCharacterPerks(app.db),
      perkPoints: character.perk_points,
    };
  });

  app.post<{ Body: unknown }>('/api/perks/take', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { perkId?: unknown };
    const perkId = typeof body.perkId === 'string' ? body.perkId : '';

    const result = takePerk(app.db, character, perkId, app.gameData.perks.perks, getProfessionBonuses(
      character.profession,
      app.gameData.professions.professions,
    ));
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }

    const updated = getCharacter(app.db)!;
    return {
      character: updated,
      perks: serializePerks(app, updated),
      takenIds: getCharacterPerks(app.db),
      perkPoints: updated.perk_points,
    };
  });
}
