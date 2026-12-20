// v0.6: enlistment-office missions (data/missions.json).
// A mission is a short chain of battles ("rooms") fought far from the office,
// with an entry fee, a level band and a payoff that is paid once per mission on
// the first completion (money/item/reputation rewards stay repeatable).
// Structural validation lives here; location/mob/item references are checked by
// createMissionsFileSchema and the loader.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const MissionItemEntrySchema = z.object({
  itemId: IdSchema,
  qty: z.number().int().min(1),
});
export type MissionItemEntry = z.infer<typeof MissionItemEntrySchema>;

export const MissionRewardSchema = z.object({
  money: z.number().int().min(0).default(0),
  // v1.49: mission payout XP (band-scaled when omitted, see missionXpReward).
  xp: z.number().int().min(0).default(0),
  // v0.55: separate operation currency, spent at the mission quartermaster.
  tokens: z.number().int().min(0).default(0),
  reputation: z.number().int().min(0).default(0),
  // Perk points are paid only the first time this mission is completed.
  perkPoints: z.number().int().min(0).default(0),
  items: z.array(MissionItemEntrySchema).default([]),
});
export type MissionReward = z.infer<typeof MissionRewardSchema>;

export const MissionRoomSchema = z.object({
  nameKey: I18nKey,
  mobIds: z.array(IdSchema).min(1).max(5),
});
export type MissionRoom = z.infer<typeof MissionRoomSchema>;

// v0.55: mission objective beyond "kill everything". Assassinate needs a
// target mob that appears in one of the rooms; survive needs a round count.
export const MissionObjectiveSchema = z
  .object({
    type: z.enum(['eliminate', 'assassinate', 'survive']),
    targetMobId: IdSchema.optional(),
    rounds: z.number().int().min(1).max(30).optional(),
  })
  .superRefine((objective, ctx) => {
    if (objective.type === 'assassinate' && !objective.targetMobId) {
      ctx.addIssue({
        code: 'custom',
        message: 'assassinate objective requires targetMobId',
        path: ['targetMobId'],
      });
    }
    if (objective.type === 'survive' && !objective.rounds) {
      ctx.addIssue({
        code: 'custom',
        message: 'survive objective requires rounds',
        path: ['rounds'],
      });
    }
  });
export type MissionObjective = z.infer<typeof MissionObjectiveSchema>;

export const MissionSchema = z
  .object({
    id: IdSchema,
    nameKey: I18nKey,
    descriptionKey: I18nKey,
    // Where the application is filed (must be a city).
    officeLocationId: IdSchema,
    // Where the squad is dropped (the battles use this location's terrain).
    battleLocationId: IdSchema,
    // Reputation reward goes to this faction.
    factionId: IdSchema,
    minLevel: z.number().int().min(1),
    maxLevel: z.number().int().min(1),
    // v0.6 enlistment office: military rank required to apply (0 = none).
    minRank: z.number().int().min(0).default(0),
    // v1.37: generated missions roll hidden enemy roster/count per run.
    randomized: z.boolean().optional(),
    // v1.49: profession starter operations require that chosen profession.
    profession: IdSchema.optional(),
    // Entry fee in army tags.
    fee: z.number().int().min(0),
    // Supplies issued on acceptance and consumed by the operation.
    kit: z.array(MissionItemEntrySchema).default([]),
    rooms: z.array(MissionRoomSchema).min(1).max(7),
    // Optional: old missions without it are plain elimination.
    objective: MissionObjectiveSchema.optional(),
    rewards: MissionRewardSchema,
  })
  .superRefine((mission, ctx) => {
    if (mission.maxLevel < mission.minLevel) {
      ctx.addIssue({
        code: 'custom',
        message: `mission.${mission.id}: maxLevel должен быть >= minLevel`,
        path: ['maxLevel'],
      });
    }
  });
export type Mission = z.infer<typeof MissionSchema>;

export const MissionsFileSchema = z
  .object({
    version: z.string(),
    missions: z.array(MissionSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, mission] of data.missions.entries()) {
      if (seen.has(mission.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат mission.id: ${mission.id}`,
          path: ['missions', i, 'id'],
        });
      }
      seen.add(mission.id);
    }
  });
export type MissionsFile = z.infer<typeof MissionsFileSchema>;

export interface MissionRefs {
  locationIds: Set<string>;
  cityIds: Set<string>;
  mobIds: Set<string>;
  itemIds: Set<string>;
  professionIds?: Set<string>;
}

function checkItemRefs(
  ctx: z.RefinementCtx,
  items: MissionItemEntry[],
  itemIds: Set<string>,
  message: string,
): void {
  for (const [i, entry] of items.entries()) {
    if (!itemIds.has(entry.itemId)) {
      ctx.addIssue({ code: 'custom', message, path: [i, 'itemId'] });
    }
  }
}

/**
 * Reference-aware schema used by the loader at startup: the office must be a
 * city, the battlefield and every room mob must exist, and the kit and reward
 * items must be real items.
 */
export function createMissionsFileSchema(refs: MissionRefs) {
  return MissionsFileSchema.superRefine((data, ctx) => {
    for (const [i, mission] of data.missions.entries()) {
      if (!refs.cityIds.has(mission.officeLocationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `mission.${mission.id}: officeLocationId ${mission.officeLocationId} не является городом`,
          path: ['missions', i, 'officeLocationId'],
        });
      }
      if (!refs.locationIds.has(mission.battleLocationId)) {
        ctx.addIssue({
          code: 'custom',
          message: `mission.${mission.id}: неизвестная battleLocationId ${mission.battleLocationId}`,
          path: ['missions', i, 'battleLocationId'],
        });
      }
      for (const [j, room] of mission.rooms.entries()) {
        for (const [k, mobId] of room.mobIds.entries()) {
          if (!refs.mobIds.has(mobId)) {
            ctx.addIssue({
              code: 'custom',
              message: `mission.${mission.id}: неизвестный mobId ${mobId}`,
              path: ['missions', i, 'rooms', j, 'mobIds', k],
            });
          }
        }
      }
      if (mission.objective?.type === 'assassinate') {
        const target = mission.objective.targetMobId;
        const present = target
          ? mission.rooms.some((room) => room.mobIds.includes(target))
          : false;
        if (!target || !refs.mobIds.has(target) || !present) {
          ctx.addIssue({
            code: 'custom',
            message: `mission.${mission.id}: цель assassinate ${target ?? '?'} не появляется в комнатах`,
            path: ['missions', i, 'objective', 'targetMobId'],
          });
        }
      }
      if (mission.profession && refs.professionIds && !refs.professionIds.has(mission.profession)) {
        ctx.addIssue({
          code: 'custom',
          message: `mission.${mission.id}: неизвестная профессия ${mission.profession}`,
          path: ['missions', i, 'profession'],
        });
      }
      checkItemRefs(
        ctx,
        mission.kit,
        refs.itemIds,
        `mission.${mission.id}: неизвестный itemId в kit`,
      );
      checkItemRefs(
        ctx,
        mission.rewards.items,
        refs.itemIds,
        `mission.${mission.id}: неизвестный itemId в rewards.items`,
      );
    }
  });
}
