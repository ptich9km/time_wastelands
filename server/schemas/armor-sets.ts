import { z } from 'zod';
import { IdSchema, I18nKey } from './common';

// v0.9 armor sets: a set is exactly five armor pieces, one per paper-doll slot.
// Bonuses now unlock at 3, 4 and 5 equipped pieces of the same set. The class
// tier table lives at the file root so all sets of a class share the same
// shape; the five-piece tier uses each set's own thematic stat.
export const ArmorSetStatSchema = z.enum(['str', 'agi', 'int', 'end', 'per', 'intel']);
export type ArmorSetStat = z.infer<typeof ArmorSetStatSchema>;

export const ArmorSetTierTypeSchema = z.enum([
  'ap', 'hp', 'dodge', 'armor', 'stat',
  // v0.42 profession sets: psi/engineer use custom profession effects; v1.50
  // profession sets for the other five also use custom tiers (including generic
  // hp/ap/armor/dodge/stat effects) while locked by requirements.profession.
  'psi_max_flat', 'psi_damage_mult', 'psi_heal_mult',
  'repair_discount', 'upgrade_discount',
]);
export type ArmorSetTierType = z.infer<typeof ArmorSetTierTypeSchema>;

export const ArmorSetTierSchema = z.object({
  pieces: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  type: ArmorSetTierTypeSchema,
  // Flat bonuses are integers; the three multiplier/discount effects are
  // fractions (1.1, 0.85, ...). The consumer adds them to the matching field.
  value: z.number().finite().min(0.01).max(100),
});

export const ArmorSetTierListSchema = z.array(ArmorSetTierSchema).length(3);

// Per-class shape: [3 pieces, 4 pieces, 5 pieces]. HP/dodge/armor values are
// fixed; AP and the five-piece stat can grow by one step with item quality.
const CLASS_TIER_TYPES = {
  light: ['ap', 'dodge', 'stat'],
  medium: ['hp', 'dodge', 'stat'],
  heavy: ['hp', 'armor', 'stat'],
} as const;

export const ArmorSetTiersSchema = z
  .object({
    light: ArmorSetTierListSchema,
    medium: ArmorSetTierListSchema,
    heavy: ArmorSetTierListSchema,
  })
  .superRefine((tiers, ctx) => {
    for (const [weightClass, expected] of Object.entries(CLASS_TIER_TYPES)) {
      const list = tiers[weightClass as keyof typeof CLASS_TIER_TYPES];
      list.forEach((tier, index) => {
        if (tier.pieces !== index + 3) {
          ctx.addIssue({
            code: 'custom',
            message: `${weightClass}: тир ${index + 1} должен требовать ${index + 3} предмета`,
            path: [weightClass, index, 'pieces'],
          });
        }
        if (tier.type !== expected[index]) {
          ctx.addIssue({
            code: 'custom',
            message: `${weightClass}: тир ${index + 3} должен иметь тип ${expected[index]}`,
            path: [weightClass, index, 'type'],
          });
        }
      });
    }
  });

export const ArmorSetSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  level: z.number().int().min(1).max(21),
  weightClass: z.enum(['light', 'medium', 'heavy']),
  // The thematic stat granted by the five-piece tier.
  stat: ArmorSetStatSchema,
  items: z.array(IdSchema).length(5),
  // v0.42: profession-locked sets carry their own 3/4/5 tiers instead of the
  // class table (which is fixed to ap/dodge/stat, hp/dodge/stat, hp/armor/stat).
  profession: IdSchema.optional(),
  // v1.51: faction-locked armor sold as one-use blueprints at faction bases.
  faction: IdSchema.optional(),
  tiers: z.array(ArmorSetTierSchema).length(3).optional(),
});

export const ArmorSetsFileSchema = z
  .object({
    version: z.string(),
    tiers: ArmorSetTiersSchema,
    sets: z.array(ArmorSetSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const setIds = new Set<string>();
    const itemIds = new Set<string>();
    for (const [index, set] of data.sets.entries()) {
      if (setIds.has(set.id)) {
        ctx.addIssue({ code: 'custom', message: `Дубликат set id: ${set.id}`, path: ['sets', index, 'id'] });
      }
      setIds.add(set.id);
      if (set.profession !== undefined) {
        if (!set.tiers) {
          ctx.addIssue({
            code: 'custom',
            message: `set.${set.id}: профессиональный сет требует свои tiers`,
            path: ['sets', index, 'tiers'],
          });
        } else {
          set.tiers.forEach((tier, tierIndex) => {
            if (tier.pieces !== tierIndex + 3) {
              ctx.addIssue({
                code: 'custom',
                message: `set.${set.id}: tiers[${tierIndex}] должен требовать ${tierIndex + 3} предмета`,
                path: ['sets', index, 'tiers', tierIndex, 'pieces'],
              });
            }
          });
        }
      } else if (set.tiers) {
        ctx.addIssue({
          code: 'custom',
          message: `set.${set.id}: tiers допустимы только для профессионального сета`,
          path: ['sets', index, 'tiers'],
        });
      }
      for (const itemId of set.items) {
        if (itemIds.has(itemId)) {
          ctx.addIssue({
            code: 'custom',
            message: `Предмет ${itemId} входит в два сета`,
            path: ['sets', index, 'items'],
          });
        }
        itemIds.add(itemId);
      }
    }
  });

export type ArmorSetTier = z.infer<typeof ArmorSetTierSchema>;
export type ArmorSetTiers = z.infer<typeof ArmorSetTiersSchema>;
export type ArmorSet = z.infer<typeof ArmorSetSchema>;
export type ArmorSetsFile = z.infer<typeof ArmorSetsFileSchema>;
