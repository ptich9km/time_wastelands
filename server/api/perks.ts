// v0.2-B1a: perk REST API — the perk tree state and taking a perk.
// No UI here (that is B1b): the shape is stable for the client to render later.

import type { FastifyInstance } from 'fastify';
import { getCharacter } from '../game/entities/character';
import { getCharacterPerks, getAvailablePerks, takePerk } from '../game/entities/perk';
import { getProfessionBonuses } from '../game/entities/profession';
import { syncMilitaryRanks } from '../game/entities/military';
import { getCharacterStatsView } from '../game/entities/character-stats';

function serializePerks(
  app: FastifyInstance,
  character: NonNullable<ReturnType<typeof getCharacter>> & {
    militaryRank?: number;
    psiUnlocked?: boolean;
  },
) {
  return getAvailablePerks(app.db, character, app.gameData.perks.perks).map((entry) => ({
    perkId: entry.perk.id,
    nameKey: entry.perk.nameKey,
    descriptionKey: entry.perk.descriptionKey,
    branch: entry.perk.branch,
    tier: entry.perk.tier,
    ...(entry.perk.chainId ? { chainId: entry.perk.chainId } : {}),
    ...(entry.perk.rank !== undefined ? { rank: entry.perk.rank } : {}),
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
    const military = syncMilitaryRanks(
      app.db,
      app.gameData.militaryRanks?.ranks ?? [],
    );
    const psiQuest = app.gameData.quests.quests.find((quest) => quest.unlocksPsi);
    const current = {
      ...character,
      militaryRank: military.rank?.rank ?? 0,
      psiUnlocked: character.psi_awakened === 1,
      effectiveStats: getCharacterStatsView(app.db, character, app.gameData).stats,
    };
    return {
      available: serializePerks(app, current),
      takenIds: getCharacterPerks(app.db),
      perkPoints: character.perk_points,
      military,
      psi: {
        unlocked: character.psi_awakened === 1,
        questId: psiQuest?.id ?? null,
        questNameKey: psiQuest?.nameKey ?? null,
        level: psiQuest?.requirements.level ?? 6,
      },
    };
  });

  app.post<{ Body: unknown }>('/api/perks/take', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { perkId?: unknown };
    const perkId = typeof body.perkId === 'string' ? body.perkId : '';

    const military = syncMilitaryRanks(
      app.db,
      app.gameData.militaryRanks?.ranks ?? [],
    );
    const psiQuest = app.gameData.quests.quests.find((quest) => quest.unlocksPsi);
    const current = {
      ...character,
      militaryRank: military.rank?.rank ?? 0,
      psiUnlocked: character.psi_awakened === 1,
      effectiveStats: getCharacterStatsView(app.db, character, app.gameData).stats,
    };
    const result = takePerk(app.db, current, perkId, app.gameData.perks.perks, getProfessionBonuses(
      character.profession,
      app.gameData.professions.professions,
    ));
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }

    const updated = getCharacter(app.db)!;
    const refreshed = {
      ...updated,
      militaryRank: military.rank?.rank ?? 0,
      psiUnlocked: updated.psi_awakened === 1,
      effectiveStats: getCharacterStatsView(app.db, updated, app.gameData).stats,
    };
    return {
      character: updated,
      perks: serializePerks(app, refreshed),
      takenIds: getCharacterPerks(app.db),
      perkPoints: updated.perk_points,
      military,
      psi: {
        unlocked: updated.psi_awakened === 1,
        questId: psiQuest?.id ?? null,
        questNameKey: psiQuest?.nameKey ?? null,
        level: psiQuest?.requirements.level ?? 6,
      },
    };
  });
}
