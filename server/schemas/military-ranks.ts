// v0.6: military rank ladder for the enlistment office. Rank perks are
// automatic rewards, not point purchases; the data file only names the ladder
// and the perk granted at each rank.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const MilitaryRankSchema = z.object({
  rank: z.number().int().min(1),
  id: IdSchema,
  nameKey: I18nKey,
  // Total mission completions (including repeats) needed for this rank.
  requiredMissions: z.number().int().min(1),
  // Auto-granted perk id from data/perks.json, branch "military".
  perkId: IdSchema,
});
export type MilitaryRank = z.infer<typeof MilitaryRankSchema>;

export const MilitaryRanksFileSchema = z
  .object({
    version: z.string(),
    ranks: z.array(MilitaryRankSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const ranks = new Set<number>();
    const ids = new Set<string>();
    let previousMissions = 0;
    for (const [i, rank] of [...data.ranks]
      .sort((a, b) => a.rank - b.rank)
      .entries()) {
      if (ranks.has(rank.rank)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат military rank: ${rank.rank}`,
          path: ['ranks', i, 'rank'],
        });
      }
      if (ids.has(rank.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат military rank id: ${rank.id}`,
          path: ['ranks', i, 'id'],
        });
      }
      if (rank.requiredMissions <= previousMissions) {
        ctx.addIssue({
          code: 'custom',
          message: `military.${rank.id}: requiredMissions должен расти`,
          path: ['ranks', i, 'requiredMissions'],
        });
      }
      previousMissions = rank.requiredMissions;
      ranks.add(rank.rank);
      ids.add(rank.id);
    }
    if (!ranks.has(1)) {
      ctx.addIssue({
        code: 'custom',
        message: 'military ranks: нужен ранг 1',
        path: ['ranks'],
      });
    }
  });
export type MilitaryRanksFile = z.infer<typeof MilitaryRanksFileSchema>;
