// v0.2-B1a: perk definitions (data/perks.json).
// Validated at startup; previousPerks must reference real perks, the perk
// graph must be acyclic, and every prerequisite must sit on a lower tier.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const PerkBranchSchema = z.enum([
  'combat',
  'survival',
  'social',
  'military',
  'psi',
]);
export type PerkBranch = z.infer<typeof PerkBranchSchema>;

// Weapon-category-scoped effects (v0.6 Reborn perk port) reuse the same list
// as the battle schema so a perk cannot target a category the engine ignores.
export const PerkWeaponCategorySchema = z.enum([
  'light', 'medium', 'heavy', 'sniper', 'melee', 'flare', 'energy',
]);
export type PerkWeaponCategory = z.infer<typeof PerkWeaponCategorySchema>;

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
  // v0.5-fix: Swift Learner-style perk that speeds up skill training.
  'skill_growth_mult',
  // v0.6: Reborn perk port.
  'weapon_damage_bonus',   // flat damage added to every shot of a category
  'weapon_hit_bonus',      // accuracy points for a weapon category
  'weapon_range_bonus',    // extra range hexes for a weapon category
  'golden_chance_bonus',   // extra golden-mob roll chance (0.1 = +10%)
  'monster_damage_mult',   // damage multiplier against mobs
  'mine_resource_mult',    // resource drop chance multiplier in mines
  'poison_resist_flat',    // poison damage reduction per tick
  'poison_immune',         // poison never applies
  'psi_heal_mult',         // psi healing multiplier
  'psi_damage_mult',       // psi damage multiplier
  'melee_max_damage',      // melee always rolls maximum damage
  'encounter_size_mult',   // more monsters per encounter (1.1 = +10%)
  'resource_qty_mult',     // more units per resource drop
  // v0.10: out-of-battle regeneration multiplier (1.25 = +25%).
  'regen_mult',
  // v0.11: percentage protection from location radiation (50 = -50% damage).
  'radiation_resist',
  // v0.6: psi-path trade-off. Firearms deal less damage; psi abilities scale up.
  'firearm_damage_mult',   // multiplier for non-melee weapon shots (0.9 = -10%)
  // v1.98: build diversification (v1.97.7 perk pass).
  'carry_capacity_mult',   // carry capacity multiplier (1.15 = +15%)
  'medicine_heal_mult',    // non-food consumable (medkit/stim) heal multiplier
  'food_heal_mult',        // one-time heal from eating food, battle and camp
  'weapon_ap_discount',    // AP discount on shoot/reload costs of a category
  // v1.99.5: Demolitionist — grenade/molotov/rocket blast damage multiplier.
  'explosive_damage_mult',
]);
export type PerkEffectType = z.infer<typeof PerkEffectTypeSchema>;

export const PerkEffectSchema = z
  .object({
    type: PerkEffectTypeSchema,
    value: z.number().finite(),
    // Optional upper bound for range effects ("1-2 damage", "2-5 poison
    // resistance"). `value` is the minimum.
    valueMax: z.number().finite().optional(),
    // Required for weapon_* effects; meaningless elsewhere.
    category: PerkWeaponCategorySchema.optional(),
  })
  .superRefine((effect, ctx) => {
    if (effect.valueMax !== undefined && effect.valueMax < effect.value) {
      ctx.addIssue({
        code: 'custom',
        message: `perk effect ${effect.type}: valueMax должен быть >= value`,
        path: ['valueMax'],
      });
    }
    if (effect.type.startsWith('weapon_') && effect.category === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `perk effect ${effect.type}: нужно указать category`,
        path: ['category'],
      });
    }
  });
export type PerkEffect = z.infer<typeof PerkEffectSchema>;

export const PerkRequirementsSchema = z.object({
  level: z.number().int().min(1),
  str: z.number().int().min(1).optional(),
  agi: z.number().int().min(1).optional(),
  int: z.number().int().min(1).optional(),
  end: z.number().int().min(1).optional(),
  per: z.number().int().min(1).optional(),
  intel: z.number().int().min(1).optional(),
  // v0.6: military rank from the enlistment office and psi quest gate.
  rank: z.number().int().min(1).optional(),
  psi: z.boolean().optional(),
  previousPerks: z.array(IdSchema),
});

export const PerkSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  branch: PerkBranchSchema,
  tier: z.number().int().min(1).max(4),
  // Optional rank chain rendered as one D2-style node (Swift Learner I-III).
  // The first rank keeps the node's tree position; later ranks are upgrades.
  chainId: IdSchema.optional(),
  rank: z.number().int().min(1).optional(),
  // Rank perks are granted by the military ladder, never bought with points.
  autoGranted: z.boolean().default(false),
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

    const chains = new Map<string, Perk[]>();
    for (const [i, perk] of data.perks.entries()) {
      if ((perk.chainId === undefined) !== (perk.rank === undefined)) {
        ctx.addIssue({
          code: 'custom',
          message: `perk.${perk.id}: chainId и rank задаются вместе`,
          path: ['perks', i, 'chainId'],
        });
      }
      if (perk.chainId !== undefined) {
        const members = chains.get(perk.chainId) ?? [];
        members.push(perk);
        chains.set(perk.chainId, members);
      }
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

    for (const [chainId, members] of chains) {
      const ranks = members
        .map((member) => member.rank!)
        .sort((a, b) => a - b);
      const branch = members[0].branch;
      for (const [i, member] of members.entries()) {
        if (member.branch !== branch) {
          ctx.addIssue({
            code: 'custom',
            message: `perk chain ${chainId}: все ранги должны быть в одной ветке`,
            path: ['perks', i, 'branch'],
          });
        }
      }
      for (const [i, rank] of ranks.entries()) {
        if (rank !== i + 1) {
          ctx.addIssue({
            code: 'custom',
            message: `perk chain ${chainId}: ранги должны идти с 1 без пропусков`,
            path: ['perks'],
          });
          break;
        }
      }
      const byRank = [...members].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
      for (const member of byRank) {
        if ((member.rank ?? 1) === 1) continue;
        const previous = byRank.find((entry) => entry.rank === (member.rank ?? 1) - 1);
        if (previous && !member.requirements.previousPerks.includes(previous.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `perk chain ${chainId}: ранг ${member.rank} должен требовать ${previous.id}`,
            path: ['perks'],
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
