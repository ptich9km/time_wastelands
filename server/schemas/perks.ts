// v0.2-B1a: perk definitions (data/perks.json).
// Validated at startup; previousPerks must reference real perks, the perk
// graph must be acyclic, and every prerequisite must sit on a lower tier.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const PerkBranchSchema = z.enum(['combat', 'survival', 'social']);
export type PerkBranch = z.infer<typeof PerkBranchSchema>;

export const PerkEffectTypeSchema = z.enum([
  'max_hp_flat',
  'ap_flat',
  'hit_bonus_flat',
  'damage_mult',
  'crit_chance_flat',
  'dodge_bonus_flat',
  'armor_bonus_flat',
  'sell_price_mult',
  'buy_price_mult',
  'xp_bonus_mult',
  'initiative_bonus_flat',
]);
export type PerkEffectType = z.infer<typeof PerkEffectTypeSchema>;

export const PerkEffectSchema = z.object({
  type: PerkEffectTypeSchema,
  value: z.number().finite(),
});

export const PerkRequirementsSchema = z.object({
  level: z.number().int().min(1),
  str: z.number().int().min(1).optional(),
  agi: z.number().int().min(1).optional(),
  int: z.number().int().min(1).optional(),
  end: z.number().int().min(1).optional(),
  per: z.number().int().min(1).optional(),
  intel: z.number().int().min(1).optional(),
  previousPerks: z.array(IdSchema),
});

export const PerkSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  branch: PerkBranchSchema,
  tier: z.number().int().min(1).max(4),
  requirements: PerkRequirementsSchema,
  effects: z.array(PerkEffectSchema).min(1),
});
export type Perk = z.infer<typeof PerkSchema>;

// Depth-first search over the prerequisite graph. Returns the id that closes
// a cycle, or null when the graph is acyclic.
function findCycle(
  perkId: string,
  byId: Map<string, Perk>,
  visiting: Set<string>,
  done: Set<string>,
): string | null {
  if (visiting.has(perkId)) return perkId;
  if (done.has(perkId)) return null;
  visiting.add(perkId);
  const perk = byId.get(perkId);
  if (perk) {
    for (const previous of perk.requirements.previousPerks) {
      const cycle = findCycle(previous, byId, visiting, done);
      if (cycle) return cycle;
    }
  }
  visiting.delete(perkId);
  done.add(perkId);
  return null;
}

export const PerksFileSchema = z
  .object({
    version: z.string(),
    perks: z.array(PerkSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const byId = new Map<string, Perk>();
    for (const [i, perk] of data.perks.entries()) {
      if (byId.has(perk.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Дубликат perk.id: ${perk.id}`,
          path: ['perks', i, 'id'],
        });
      }
      byId.set(perk.id, perk);
    }

    for (const [i, perk] of data.perks.entries()) {
      for (const [j, previousId] of perk.requirements.previousPerks.entries()) {
        const previous = byId.get(previousId);
        if (!previous) {
          ctx.addIssue({
            code: 'custom',
            message: `perk.${perk.id}: неизвестный previousPerk ${previousId}`,
            path: ['perks', i, 'requirements', 'previousPerks', j],
          });
          continue;
        }
        if (previous.tier >= perk.tier) {
          ctx.addIssue({
            code: 'custom',
            message: `perk.${perk.id}: tier предыдущего перка ${previousId} (${previous.tier}) должен быть меньше ${perk.tier}`,
            path: ['perks', i, 'requirements', 'previousPerks', j],
          });
        }
      }
    }

    // Cycles are reported once per starting perk; deduplicate by cycle id set.
    const reported = new Set<string>();
    for (const perk of data.perks) {
      const cycle = findCycle(perk.id, byId, new Set(), new Set());
      if (cycle && !reported.has(cycle)) {
        reported.add(cycle);
        ctx.addIssue({
          code: 'custom',
          message: `Цикл в previousPerks, начиная с ${perk.id}`,
          path: ['perks'],
        });
      }
    }
  });

export type PerksFile = z.infer<typeof PerksFileSchema>;
