// v0.6 Spec-15: shared profession rank ladder (data/profession-ranks.json).

import { z } from 'zod';
import { I18nKey } from './common';

export const ProfessionRankSchema = z.object({
  rank: z.number().int().min(1),
  points: z.number().int().min(0),
  titleKey: I18nKey,
  contractMoneyMult: z.number().positive(),
});
export type ProfessionRank = z.infer<typeof ProfessionRankSchema>;

export const ProfessionRanksFileSchema = z
  .object({
    version: z.string(),
    ranks: z.array(ProfessionRankSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const ranks = new Set<number>();
    let previousPoints = -1;
    for (const [i, rank] of data.ranks.entries()) {
      if (ranks.has(rank.rank)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate profession rank ${rank.rank}`,
          path: ['ranks', i, 'rank'],
        });
      }
      ranks.add(rank.rank);
      if (rank.points <= previousPoints) {
        ctx.addIssue({
          code: 'custom',
          message: 'Profession rank points must increase',
          path: ['ranks', i, 'points'],
        });
      }
      previousPoints = rank.points;
    }
    const first = [...data.ranks].sort((a, b) => a.rank - b.rank)[0];
    if (first && first.points !== 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Rank 1 must start at 0 points',
        path: ['ranks'],
      });
    }
  });

export type ProfessionRanksFile = z.infer<typeof ProfessionRanksFileSchema>;
