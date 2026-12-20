// v0.2-C1a: quest definitions (data/quests.json).
// Structural validation lives here; targetId references are checked against the
// other data files through createQuestsFileSchema (loader) so the schema stays
// independent of the rest of the data set in unit tests.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

// v0.2-C1c: mirrors RequirementsSchema but adds the quest-chain prerequisite.
// Kept local so the generic requirements object stays free of quest semantics.
export const QuestRequirementsSchema = z
  .object({
    level: z.number().int().min(1).optional(),
    str: z.number().int().min(1).optional(),
    agi: z.number().int().min(1).optional(),
    int: z.number().int().min(1).optional(),
    end: z.number().int().min(1).optional(),
    per: z.number().int().min(1).optional(),
    intel: z.number().int().min(1).optional(),
    previousQuests: z.array(IdSchema).default([]),
  })
  .default({ previousQuests: [] });
export type QuestRequirements = z.infer<typeof QuestRequirementsSchema>;

export const QuestObjectiveTypeSchema = z.enum([
  'kill',
  'fetch',
  'explore',
  'talk',
  'join_faction',
]);
export type QuestObjectiveType = z.infer<typeof QuestObjectiveTypeSchema>;

export const QuestObjectiveSchema = z.object({
  type: QuestObjectiveTypeSchema,
  targetId: IdSchema,
  count: z.number().int().min(1),
  descriptionKey: I18nKey,
  // v1.21: hand-in fetch quests set this to remove the held items on turn-in.
  // Craft tutorials leave it unset so the crafted gear stays with the player.
  consume: z.boolean().optional(),
});
export type QuestObjective = z.infer<typeof QuestObjectiveSchema>;

export const QuestRewardItemSchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type QuestRewardItem = z.infer<typeof QuestRewardItemSchema>;

export const QuestRewardsSchema = z.object({
  xp: z.number().int().min(0),
  money: z.number().int().min(0),
  reputation: z.number().int().min(0).default(0),
  items: z.array(QuestRewardItemSchema).default([]),
  // v0.26: recipes taught for turning the quest in (psi kits after the
  // awakening). Recipes needed to *finish* the quest go to `startRecipes`.
  recipes: z.array(IdSchema).default([]),
});
export type QuestRewards = z.infer<typeof QuestRewardsSchema>;

// v0.26: a choice offered when the quest is accepted. The picked option decides
// which recipes the trainer hands out and which object the quest tracks when
// the objective depends on the pick (e.g. "craft the weapon you chose").
export const QuestChoiceOptionSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  recipeIds: z.array(IdSchema).default([]),
  objectiveTargetId: IdSchema.optional(),
  objectiveDescriptionKey: I18nKey.optional(),
});
export type QuestChoiceOption = z.infer<typeof QuestChoiceOptionSchema>;

export const QuestChoiceSchema = z.object({
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  options: z.array(QuestChoiceOptionSchema).min(2),
});
export type QuestChoice = z.infer<typeof QuestChoiceSchema>;

export const QuestSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  giverNpcId: IdSchema,
  // v0.5: faction-only quest chain. Absent = neutral/general quest.
  factionId: IdSchema.optional(),
  // v0.6 Spec-15: faction intro quests are open to everyone (`gate: 'any'`)
  // and pay reputation to `reputationFactionId` (usually the same faction).
  gate: z.enum(['member', 'any']).optional(),
  reputationFactionId: IdSchema.optional(),
  // v0.6: turning this quest in unlocks the psi perk tab and abilities.
  unlocksPsi: z.boolean().default(false),
  // v1.49: only offered/accepted through an interlude card, never the NPC list.
  interludeOnly: z.boolean().optional(),
  requirements: QuestRequirementsSchema,
  // v0.26: recipes granted on accept, before the objectives start.
  startRecipes: z.array(IdSchema).default([]),
  // v0.26: optional branching choice presented on accept.
  choice: QuestChoiceSchema.optional(),
  objectives: z.array(QuestObjectiveSchema).min(1).max(3),
  rewards: QuestRewardsSchema,
});
export type Quest = z.infer<typeof QuestSchema>;

/**
 * Returns the first previousQuests cycle as an id path (A → B → A), or null.
 * Quest ids that are not part of the file are ignored here; existence is
 * reported separately by the superRefine below.
 */
export function findPreviousQuestCycle(quests: Quest[]): string[] | null {
  const byId = new Map(quests.map((quest) => [quest.id, quest]));
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (id: string): string[] | null => {
    const mark = state.get(id);
    if (mark === 'visiting') {
      const start = stack.indexOf(id);
      return [...stack.slice(start), id];
    }
    if (mark === 'done') return null;

    state.set(id, 'visiting');
    stack.push(id);
    for (const previous of byId.get(id)?.requirements.previousQuests ?? []) {
      if (!byId.has(previous)) continue;
      const cycle = visit(previous);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };

  for (const quest of quests) {
    const cycle = visit(quest.id);
    if (cycle) return cycle;
  }
  return null;
}

export const QuestsFileSchema = z
  .object({
    version: z.string(),
    quests: z.array(QuestSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, quest] of data.quests.entries()) {
      if (seen.has(quest.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат quest.id: ${quest.id}`,
          path: ['quests', i, 'id'],
        });
      }
      seen.add(quest.id);
    }

    // v0.2-C1c: chain references must exist and must not loop.
    for (const [i, quest] of data.quests.entries()) {
      for (const [j, previous] of (quest.requirements.previousQuests ?? []).entries()) {
        if (previous === quest.id) {
          ctx.addIssue({
            code: 'custom',
            message: `quest.${quest.id}: previousQuests содержит самоссылку`,
            path: ['quests', i, 'requirements', 'previousQuests', j],
          });
        } else if (!seen.has(previous)) {
          ctx.addIssue({
            code: 'custom',
            message: `quest.${quest.id}: неизвестный previousQuest ${previous}`,
            path: ['quests', i, 'requirements', 'previousQuests', j],
          });
        }
      }
    }

    const cycle = findPreviousQuestCycle(data.quests);
    if (cycle) {
      ctx.addIssue({
        code: 'custom',
        message: `Цикл в previousQuests: ${cycle.join(' -> ')}`,
        path: ['quests'],
      });
    }

    // v0.26: choice options must be unique and their pick must describe how
    // the objective follows the choice.
    for (const [i, quest] of data.quests.entries()) {
      if (!quest.choice) continue;
      const optionIds = new Set<string>();
      for (const [j, option] of quest.choice.options.entries()) {
        if (optionIds.has(option.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `quest.${quest.id}: дубликат choice.options.id ${option.id}`,
            path: ['quests', i, 'choice', 'options', j, 'id'],
          });
        }
        optionIds.add(option.id);
      }
    }
  });

export type QuestsFile = z.infer<typeof QuestsFileSchema>;

export interface QuestTargetRefs {
  mobIds: Set<string>;
  itemIds: Set<string>;
  locationIds: Set<string>;
  npcIds: Set<string>;
  factionIds: Set<string>;
}

/** Set of known ids for the data file an objective type points at. */
export function targetsForType(type: QuestObjectiveType, refs: QuestTargetRefs): Set<string> {
  switch (type) {
    case 'kill':
      return refs.mobIds;
    case 'fetch':
      return refs.itemIds;
    case 'explore':
      return refs.locationIds;
    case 'talk':
      return refs.npcIds;
    case 'join_faction':
      return refs.factionIds;
  }
}

/**
 * Reference-aware schema used by the loader at startup: every objective
 * targetId must exist in the matching data file.
 */
export function createQuestsFileSchema(refs: QuestTargetRefs) {
  return QuestsFileSchema.superRefine((data, ctx) => {
    for (const [i, quest] of data.quests.entries()) {
      for (const [j, objective] of quest.objectives.entries()) {
        const known = targetsForType(objective.type, refs);
        if (!known.has(objective.targetId)) {
          ctx.addIssue({
            code: 'custom',
            message: `quest.${quest.id}: неизвестный targetId ${objective.targetId} для типа ${objective.type}`,
            path: ['quests', i, 'objectives', j, 'targetId'],
          });
        }
      }
    }
  });
}
