// v1.76: declarative achievement catalog. Progress metrics are computed
// lazily from existing persisted counters; a threshold crossing unlocks the
// achievement once and pays its money reward.

import { z } from 'zod';

export const ACHIEVEMENT_GROUPS = ['combat', 'wealth', 'character', 'world', 'quests', 'craft'] as const;
export type AchievementGroup = (typeof ACHIEVEMENT_GROUPS)[number];

export const ACHIEVEMENT_METRICS = [
  'kills',
  'battles_won',
  'boss_kills',
  'pvp_kills',
  'money',
  'level',
  'locations_visited',
  'quests_completed',
  'missions_completed',
  'contracts_completed',
  'recipes_known',
] as const;
export type AchievementMetric = (typeof ACHIEVEMENT_METRICS)[number];

export const AchievementSchema = z
  .object({
    id: z.string().min(1),
    group: z.enum(ACHIEVEMENT_GROUPS),
    /** 1 = bronze, 2 = silver, 3 = gold; drives the reward and the ring art. */
    tier: z.number().int().min(1).max(3),
    metric: z.enum(ACHIEVEMENT_METRICS),
    threshold: z.number().int().min(1),
    rewardMoney: z.number().int().min(0),
    nameKey: z.string().min(1),
    descKey: z.string().min(1),
  })
  .strict();

export type Achievement = z.infer<typeof AchievementSchema>;

export const AchievementsFileSchema = z
  .object({
    version: z.string(),
    achievements: z.array(AchievementSchema).min(1),
  })
  .strict()
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    for (const entry of file.achievements) {
      if (seen.has(entry.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate achievement id ${entry.id}` });
      }
      seen.add(entry.id);
    }
    // Within one metric the thresholds should grow with the tier so the
    // ladder reads naturally (10 -> 100 -> 500 kills).
    const byMetric = new Map<string, { tier: number; threshold: number }[]>();
    for (const entry of file.achievements) {
      const list = byMetric.get(entry.metric) ?? [];
      list.push({ tier: entry.tier, threshold: entry.threshold });
      byMetric.set(entry.metric, list);
    }
    for (const [metric, list] of byMetric) {
      const sorted = [...list].sort((a, b) => a.tier - b.tier);
      for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i].threshold <= sorted[i - 1].threshold) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `metric ${metric}: tier ${sorted[i].tier} threshold must exceed tier ${sorted[i - 1].tier}`,
          });
        }
      }
    }
  });

export type AchievementsFile = z.infer<typeof AchievementsFileSchema>;
