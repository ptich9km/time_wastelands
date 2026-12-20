// v0.2-C1a: quest REST API — list, start and turn in.
// No quest UI here (that is C1b); the shape is stable for the client.

import type { FastifyInstance } from 'fastify';
import type { QuestObjective, QuestObjectiveType } from '../schemas/quests';
import { getCharacter } from '../game/entities/character';
import {
  abandonQuest,
  claimQuest,
  getAvailableQuests,
  resolvedObjectives,
  startQuest,
  type AvailableQuest,
} from '../game/entities/quest';
import { getCharacterPerkBonuses } from '../game/entities/perk';
import { getCharacterProfessionBonuses } from '../game/entities/profession';
import { getPatrolMob } from '../game/entities/faction';

type QuestEntry = {
  questId: string;
  nameKey: string;
  descriptionKey: string;
  giverNpcId: string;
  giverLocationId?: string;
  giverLocationNameKey?: string;
  giverHere: boolean;
  unlocksPsi: boolean;
  factionId?: string;
  reputationFactionId?: string;
  previousQuests: string[];
  requirements: {
    level?: number;
    str?: number;
    agi?: number;
    int?: number;
    end?: number;
    per?: number;
    intel?: number;
    previousQuests: string[];
  };
  status: AvailableQuest['status'];
  progress: Record<number, number>;
  canStart: boolean;
  reason?: AvailableQuest['reason'];
  // v0.26: recipes taught on accept and the branching choice, if any.
  startRecipeNameKeys: string[];
  chosenChoiceId?: string;
  choice?: {
    nameKey: string;
    descriptionKey: string;
    options: Array<{
      id: string;
      nameKey: string;
      descriptionKey: string;
      recipeIds: string[];
      recipeNameKeys: string[];
    }>;
  };
  objectives: Array<{
    type: QuestObjectiveType;
    targetId: string;
    count: number;
    descriptionKey: string;
    targetNameKey?: string;
    targetLocationId?: string;
    targetLocationNameKey?: string;
    targetIconImage?: string;
    targetHere?: boolean;
  }>;
  rewards: {
    xp: number;
    money: number;
    reputation: number;
    items: Array<{
      itemId: string;
      qty: number;
      nameKey?: string;
      icon?: string;
      iconImage?: string;
    }>;
    recipeNameKeys: string[];
  };
};

function objectiveTarget(
  app: FastifyInstance,
  objective: QuestObjective,
  currentLocationId: string,
): QuestEntry['objectives'][number] {
  const world = app.gameData.world;
  const base = {
    type: objective.type,
    targetId: objective.targetId,
    count: objective.count,
    descriptionKey: objective.descriptionKey,
  };
  if (objective.type === 'explore') {
    const location = world.locations.find((entry) => entry.id === objective.targetId);
    if (!location) return base;
    return {
      ...base,
      targetNameKey: location.nameKey,
      targetLocationId: location.id,
      targetLocationNameKey: location.nameKey,
      targetHere: location.id === currentLocationId,
    };
  }
  if (objective.type === 'talk') {
    const npc = app.gameData.npcs.npcs.find((entry) => entry.id === objective.targetId);
    if (!npc) return base;
    const location = world.locations.find((entry) => entry.id === npc.locationId);
    return {
      ...base,
      targetNameKey: npc.nameKey,
      ...(location
        ? {
            targetLocationId: location.id,
            targetLocationNameKey: location.nameKey,
            targetHere: location.id === currentLocationId,
          }
        : {}),
    };
  }
  if (objective.type === 'kill') {
    const mob = app.gameData.mobs.mobs.find((entry) => entry.id === objective.targetId);
    if (mob) return { ...base, targetNameKey: mob.nameKey };
    // v0.65: faction patrols are code-level mobs with i18n keys.
    const patrol = getPatrolMob(objective.targetId);
    return patrol ? { ...base, targetNameKey: patrol.nameKey } : base;
  }
  if (objective.type === 'fetch') {
    const item = app.gameData.items.items.find((entry) => entry.id === objective.targetId);
    return item
      ? {
          ...base,
          targetNameKey: item.nameKey,
          ...(item.iconImage ? { targetIconImage: item.iconImage } : {}),
        }
      : base;
  }
  if (objective.type === 'join_faction') {
    return { ...base, targetNameKey: `faction.${objective.targetId}.name` };
  }
  return base;
}

function serialize(app: FastifyInstance): QuestEntry[] {
  const character = getCharacter(app.db);
  if (!character) return [];
  const npcById = new Map(app.gameData.npcs.npcs.map((npc) => [npc.id, npc]));
  const locationById = new Map(
    app.gameData.world.locations.map((location) => [location.id, location]),
  );
  const recipeNameKeys = new Map(
    app.gameData.recipes.recipes.map((recipe) => [recipe.id, recipe.nameKey]),
  );
  const recipeKey = (recipeId: string) =>
    recipeNameKeys.get(recipeId) ?? `recipe.${recipeId}.name`;
  return getAvailableQuests(
    app.db,
    character,
    app.gameData.quests.quests,
    app.gameData.npcs.npcs,
    app.gameData.world,
  ).map((entry) => {
    const giver = npcById.get(entry.quest.giverNpcId);
    const giverLocation = giver ? locationById.get(giver.locationId) : undefined;
    const requirements = entry.quest.requirements;
    const choice = entry.quest.choice;
    return {
      questId: entry.quest.id,
      nameKey: entry.quest.nameKey,
      descriptionKey: entry.quest.descriptionKey,
      giverNpcId: entry.quest.giverNpcId,
      ...(giver ? { giverLocationId: giver.locationId } : {}),
      ...(giverLocation ? { giverLocationNameKey: giverLocation.nameKey } : {}),
      giverHere: Boolean(giver && giver.locationId === character.location_id),
      unlocksPsi: entry.quest.unlocksPsi,
      ...(entry.quest.factionId ? { factionId: entry.quest.factionId } : {}),
      ...(entry.quest.reputationFactionId
        ? { reputationFactionId: entry.quest.reputationFactionId }
        : {}),
      previousQuests: requirements.previousQuests ?? [],
      requirements,
      status: entry.status,
      progress: entry.progress,
      canStart: entry.canStart,
      ...(entry.reason ? { reason: entry.reason } : {}),
      startRecipeNameKeys: entry.quest.startRecipes.map(recipeKey),
      ...(entry.choiceId ? { chosenChoiceId: entry.choiceId } : {}),
      ...(choice
        ? {
            choice: {
              nameKey: choice.nameKey,
              descriptionKey: choice.descriptionKey,
              options: choice.options.map((option) => ({
                id: option.id,
                nameKey: option.nameKey,
                descriptionKey: option.descriptionKey,
                recipeIds: option.recipeIds,
                recipeNameKeys: option.recipeIds.map(recipeKey),
              })),
            },
          }
        : {}),
      // v0.26: a taken branching quest reports the objective it actually
      // tracks, not the placeholder one from the data file.
      objectives: resolvedObjectives(entry.quest, entry.choiceId).map((objective) =>
        objectiveTarget(app, objective, character.location_id),
      ),
      rewards: {
        ...entry.quest.rewards,
        items: entry.quest.rewards.items.map((reward) => {
          const item = app.gameData.items.items.find(
            (row) => row.id === reward.itemId,
          );
          return {
            ...reward,
            ...(item?.nameKey ? { nameKey: item.nameKey } : {}),
            ...(item?.icon ? { icon: item.icon } : {}),
            ...(item?.iconImage ? { iconImage: item.iconImage } : {}),
          };
        }),
        recipeNameKeys: entry.quest.rewards.recipes.map(recipeKey),
      },
    };
  });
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
    const body = (req.body ?? {}) as { questId?: unknown; choiceId?: unknown };
    const questId = typeof body.questId === 'string' ? body.questId : '';
    const choiceId = typeof body.choiceId === 'string' ? body.choiceId : undefined;

    const result = startQuest(app.db, character, questId, app.gameData.quests.quests, {
      choiceId,
    });
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    // `quests` keeps the flat list for older clients/tests; the grouped fields
    // are what the quest log renders, the same shape GET /api/quests returns.
    const entries = serialize(app);
    return { quests: entries, ...group(entries) };
  });


  app.post<{ Body: unknown }>('/api/quests/abandon', async (req, reply) => {
    const character = getCharacter(app.db);
    if (!character) {
      return reply.status(404).send({ error: 'no_character' });
    }
    const body = (req.body ?? {}) as { questId?: unknown };
    const questId = typeof body.questId === 'string' ? body.questId : '';
    const result = abandonQuest(app.db, questId, app.gameData.quests.quests);
    if (!result.ok) return reply.status(400).send({ error: result.error });
    const entries = serialize(app);
    return { ok: true, quests: entries, ...group(entries) };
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
        world: app.gameData.world,
        npcs: app.gameData.npcs.npcs,
      },
    );
    if (!result.ok) {
      return reply.status(400).send({ error: result.error });
    }
    return {
      character: getCharacter(app.db),
      rewards: result.rewards,
      city: result.city ?? null,
    };
  });
}
