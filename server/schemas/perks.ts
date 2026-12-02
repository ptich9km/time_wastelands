// v0.2-B1a: perk definitions (data/perks.json).
// Validated at startup; previousPerks must reference real perks, the perk
// graph must be acyclic, and every prerequisite must sit on a lower tier.

import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

export const PerkBranchSchema = z.enum(['combat', 'survival', 'social']);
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
  'death_keep_ratio',      // share of the lost resources kept on death
  'psi_heal_mult',         // psi healing multiplier
  'psi_damage_mult',       // psi damage multiplier
  'melee_max_damage',      // melee always rolls maximum damage
  'encounter_size_mult',   // more monsters per encounter (1.1 = +10%)
  'resource_qty_mult',     // more units per resource drop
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
