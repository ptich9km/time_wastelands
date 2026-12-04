// v0.2-C1a: quest REST API — list, start and turn in.
// No quest UI here (that is C1b); the shape is stable for the client.

import type { FastifyInstance } from 'fastify';
import type { QuestObjectiveType } from '../schemas/quests';
import { getCharacter } from '../game/entities/character';
import {
  claimQuest,
  getAvailableQuests,
  startQuest,
  type AvailableQuest,
} from '../game/entities/quest';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getCharacterProfessionBonuses } from '../game/entities/profession';

type QuestEntry = {
  questId: string;
  nameKey: string;
  descriptionKey: string;
  giverNpcId: string;
  unlocksPsi: boolean;
  factionId?: string;
  previousQuests: string[];
  status: AvailableQuest['status'];
  progress: Record<number, number>;
  canStart: boolean;
  reason?: AvailableQuest['reason'];
  objectives: Array<{
    type: QuestObjectiveType;
    targetId: string;
    count: number;
    descriptionKey: string;
  }>;
  rewards: {
    xp: number;
    money: number;
    reputation: number;
    items: Array<{ itemId: string; qty: number }>;
  };
};

function serialize(app: FastifyInstance): QuestEntry[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  return getAvailableQuests(
    app.db,
    character,
    app.gameData.quests.quests,
    app.gameData.npcs.npcs,
    app.gameData.world,
  ).map((entry) => ({
    questId: entry.quest.id,
    nameKey: entry.quest.nameKey,
    descriptionKey: entry.quest.descriptionKey,
    giverNpcId: entry.quest.giverNpcId,
    unlocksPsi: entry.quest.unlocksPsi,
    ...(entry.quest.factionId ? { factionId: entry.quest.factionId } : {}),
    previousQuests: entry.quest.requirements.previousQuests ?? [],
    status: entry.status,
    progress: entry.progress,
    canStart: entry.canStart,
    ...(entry.reason ? { reason: entry.reason } : {}),
    objectives: entry.quest.objectives.map((objective) => ({
      type: objective.type,
      targetId: objective.targetId,
      count: objective.count,
      descriptionKey: objective.descriptionKey,
    })),
    rewards: entry.quest.rewards,
  }));
}

function group(entries: QuestEntry[]) {
  return {
    available: entries.filter((entry) => entry.status === 'available'),
    active: entries.filter((entry) => entry.status === 'active'),
    completed: entries.filter(
      (entry) => entry.status === 'completed' || entry.status === 'turned_in',
    ),
  };
}

export async function questRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/quests', async (_req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    return group(serialize(app));
  });

  app.post<{ Body: unknown }>('/api/quests/start', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { questId?: unknown };
    const questId = typeof body.questId === 'string' ? body.questId : '';

    const result = startQuest(app.db, character, questId, app.gameData.quests.quests);
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    // `quests` keeps the flat list for older clients/tests; the grouped fields
    // are what the quest log renders, the same shape GET /api/quests returns.
    const entries = serialize(app);
    return { quests: entries, ...group(entries) };
  });

  app.post<{ Body: unknown }>('/api/quests/claim', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { questId?: unknown };
    const questId = typeof body.questId === 'string' ? body.questId : '';

    const result = claimQuest(
      app.db,
      character,
      questId,
      app.gameData.quests.quests,
      {
        levelTable: app.gameData.levelTable,
        xpConfig: app.gameData.battleConfig.xp,
        perkBonuses: getCharacterPerkBonuses(app.db, app.gameData.perks.perks),
        professionBonuses: getCharacterProfessionBonuses(
          app.db,
          app.gameData.professions.professions,
        ),
        items: app.gameData.items.items,
      },
    );
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    return { character: getCharacter(app.db), rewards: result.rewards };
  });
}
