import { z } from 'zod';
import {
  IdSchema, I18nKey, RaritySchema, RequirementsSchema,
  ZoneArmorSchema, RangeSchema,
} from './common';

// v2.0: five weapon categories in MVP (no thrown/energy/bio).
// v0.5: flare guns and energy weapons are now real categories; thrown items
// use their own `throwable` item type below.
export const WeaponCategorySchema = z.enum([
  'light', 'medium', 'heavy', 'sniper', 'melee', 'flare', 'energy',
]);
// v0.2-C5: "energy" added for plasma weapons. v0.5: flare cartridges.
export const AmmoTypeSchema = z.enum(['light', 'medium', 'heavy', 'rail', 'energy', 'flare', 'rocket']);
export const ArmorSlotSchema = z.enum(['head', 'torso', 'jacket', 'legs', 'boots']);
export const EffectKindSchema = z.enum(['poison', 'bleed', 'stun', 'burn', 'smoke', 'flash']);

export const StatBonusKeySchema = z.enum(['str', 'agi', 'int', 'end', 'per', 'intel']);
export type StatBonusKey = z.infer<typeof StatBonusKeySchema>;

// v0.8: equipment can add flat stats. The character sheet renders these as
// green values with the usual 2 s breakdown tooltip.
export const StatBonusesSchema = z.object({
  str: z.number().int().min(-50).max(50).default(0),
  agi: z.number().int().min(-50).max(50).default(0),
  int: z.number().int().min(-50).max(50).default(0),
  end: z.number().int().min(-50).max(50).default(0),
  per: z.number().int().min(-50).max(50).default(0),
  intel: z.number().int().min(-50).max(50).default(0),
});
export type StatBonuses = z.infer<typeof StatBonusesSchema>;

const BaseItem = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey,
  icon: z.string().min(1).max(4),      // emoji
  iconImage: z.string().min(1).optional(),
  price: z.number().int().min(1),
  weight: z.number().min(0),
  rarity: RaritySchema.default('common'),
  requirements: RequirementsSchema,
  durability: z.number().int().min(1).default(100),
  tags: z.array(z.string()).default([]),
  // v0.8: flat stat bonuses while the item is equipped.
  statBonuses: StatBonusesSchema.optional(),
});

// sniper === true if and only if weaponCategory === 'sniper'.
function checkSniperConsistency(
  w: { weaponCategory: string; sniper: boolean },
  ctx: z.RefinementCtx,
): void {
  if (w.sniper && w.weaponCategory !== 'sniper') {
    ctx.addIssue({ code: 'custom', message: 'sniper: true допустим только для weaponCategory "sniper"', path: ['sniper'] });
  }
  if (w.weaponCategory === 'sniper' && !w.sniper) {
    ctx.addIssue({ code: 'custom', message: 'weaponCategory "sniper" требует sniper: true', path: ['sniper'] });
  }
}

export const WeaponItemSchema = BaseItem.extend({
  type: z.literal('weapon'),
  slot: z.literal('weapon'),
  weaponCategory: WeaponCategorySchema,
  handsRequired: z.union([z.literal(1), z.literal(2)]).default(1),
  level: z.number().int().min(1),                 // weapon level for the armor formula
  damage: RangeSchema,
  range: z.number().int().min(1),                 // hexes
  spread: z.number().int().min(0).max(100),       // hit % at max range
  sniper: z.boolean().default(false),             // special sniper hit model
  apCost: z.number().int().min(1),                // AP per shot
  reloadAp: z.number().int().min(1),              // AP per reload
  pen: z.number().int().min(0).max(100),          // armor penetration %
  charges: z.number().int().min(1).optional(),    // magazine size (firearms)
  ammoType: AmmoTypeSchema.optional(),
  // v0.2-A4: shots fired per attack (1 = single shot, up to maxBurst in config).
  burst: z.number().int().min(1).max(5).default(1),
  // v0.99: shotgun pellets per shell; 1 for every other weapon.
  pellets: z.number().int().min(1).max(12).default(1),
  // v0.5: reputation needed with the item's `faction:<id>` tag to buy it.
  // 0 is the faction's default starter weapon; the rest unlock through contracts.
  factionRep: z.number().int().min(0).default(0),
  // v0.5 spec-12: flare guns apply a battlefield effect around the target hex.
  flareEffect: z.enum(['smoke', 'flash', 'burn']).optional(),
  flareRadius: z.number().int().min(0).max(3).default(1),
  flareDuration: z.number().int().min(1).max(5).default(1),
})
  .refine(w => !w.charges || !!w.ammoType, 'Если есть charges, нужен ammoType')
  .refine(
    w => !w.flareEffect || w.weaponCategory === 'flare',
    'flareEffect допустим только для weaponCategory "flare"',
  )
  .superRefine(checkSniperConsistency);

export const ArmorItemSchema = BaseItem.extend({
  type: z.literal('armor'),
  slot: ArmorSlotSchema,
  level: z.number().int().min(1),                 // armor level for the absorption formula
  armor: ZoneArmorSchema,
  // v0.11: percentage radiation protection. Omitted pieces use a level-based
  // fallback in server/game/entities/radiation.ts.
  radiationProtection: z.number().int().min(0).max(100).optional(),
  // v0.99: separate energy-hit-zone resistance (DR stays in `armor`).
  energyArmor: ZoneArmorSchema.optional(),
  // v0.6 armor sets: optional so the legacy 11 armor items stay valid.
  setId: IdSchema.optional(),
});

// v0.3: timed positive effects. Only AP is consumed by the engine for now;
// unknown payload keys would be dead data, so the schema stays narrow.
export const ConsumableBuffSchema = z.object({
  apBonus: z.number().int().min(1).max(50),
});

// v0.70: cooked food applies one persistent out-of-battle stat buff. Only one
// food buff can be active at a time, so eating another dish replaces it.
export const FoodBuffSchema = z.object({
  stats: StatBonusesSchema.optional(),
  hpFlat: z.number().int().min(0).max(200).default(0),
  apFlat: z.number().int().min(0).max(50).default(0),
  durationSeconds: z.number().int().min(10).max(86400),
});

export const ConsumableItemSchema = BaseItem.extend({
  type: z.literal('consumable'),
  effect: z.object({
    heal: z.number().int().min(0).default(0),
    // v0.3: one consumable can clear several negative effects.
    cure: z.array(EffectKindSchema).default([]),
    restoreCharges: z.number().int().min(0).optional(),
    // v0.16: psi kits restore the active-ability pool, not HP.
    psiRestore: z.number().int().min(0).optional(),
    durationRounds: z.number().int().min(1).optional(),
    buff: ConsumableBuffSchema.optional(),
    // v0.70: dishes (food) carry a timed stat buff.
    foodBuff: FoodBuffSchema.optional(),
  }),
}).superRefine((item, ctx) => {
  if (item.effect.buff && item.effect.durationRounds === undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'effect.buff требует durationRounds',
      path: ['effect', 'durationRounds'],
    });
  }
});

export const AmmoItemSchema = BaseItem.extend({
  type: z.literal('ammo'),
  ammoType: AmmoTypeSchema,
  charges: z.number().int().min(1),
  damageBonus: z.number().int().min(0).default(0), // added to weapon damage
  // v0.5-fix: AP/energy rounds also improve the penetration roll.
  penBonus: z.number().int().min(0).default(0),
});

export const BlastSchema = z.object({
  neighborDamageMult: z.number().min(0).max(1).default(0.5),
  shrapnelChance: z.number().min(0).max(1).default(0.35),
  shrapnelDamageMult: z.number().min(0).max(1).default(0.25),
  shrapnelMax: z.number().int().min(0).max(2).default(2),
});

// v0.5 spec-12: grenades, knives and improvised bombs do not occupy the weapon
// slot. They are consumed from the inventory by the `throw` action.
export const ThrowableItemSchema = BaseItem.extend({
  type: z.literal('throwable'),
  slot: z.literal('thrown'),
  weaponCategory: z.literal('thrown'),
  level: z.number().int().min(1).default(1),
  damage: RangeSchema,
  range: z.number().int().min(1).max(4),
  apCost: z.number().int().min(1).default(8),
  pen: z.number().int().min(0).max(100).default(0),
  blast: BlastSchema.default({
    neighborDamageMult: 0.5,
    shrapnelChance: 0.35,
    shrapnelDamageMult: 0.25,
    shrapnelMax: 2,
  }),
  effect: z.object({
    kind: z.enum(['smoke', 'flash', 'burn']),
    durationRounds: z.number().int().min(1).max(5).default(1),
    // 0 = only the landing hex, 1 = centre plus neighbours (smoke/flash).
    radius: z.number().int().min(0).max(1).default(0),
    damagePerRound: z.number().int().min(0).optional(),
  }).optional(),
  // v1.70: player-only deployable holographic barrier. The throw places a
  // temporary obstacle on the chosen empty hex instead of exploding.
  barrier: z.object({
    type: z.literal('holo_barrier').default('holo_barrier'),
    ttlRounds: z.number().int().min(1).max(10).default(3),
  }).optional(),
});

export const MiscItemSchema = BaseItem.extend({
  type: z.literal('misc'),
});

// v0.23: backpacks are their own equipment type. They grant inventory cells
// and carry capacity, but they are not armor: no hit zones, sets or repair.
export const BackpackItemSchema = BaseItem.extend({
  type: z.literal('backpack'),
  slot: z.literal('backpack'),
  level: z.number().int().min(1),
  backpack: z.object({
    cells: z.number().int().min(1).max(999),
    capacityKg: z.number().min(0).max(10000),
    // Share of the carried weight ignored by the AP load penalty.
    loadReduction: z.number().min(0).max(0.9),
  }),
});

// v0.6: one-use recipe scroll. L5-L8 armor recipes drop from bosses, golden
// NPCs and enlistment-office rewards; using the scroll starts one craft and
// consumes it, while L2-L4 stay trainer-taught permanent recipes.
export const RecipeItemSchema = BaseItem.extend({
  type: z.literal('recipe'),
  recipeId: IdSchema,
});

export const ItemSchema = z.discriminatedUnion('type', [
  WeaponItemSchema, ArmorItemSchema, ConsumableItemSchema, AmmoItemSchema,
  ThrowableItemSchema, MiscItemSchema, RecipeItemSchema, BackpackItemSchema,
]);

export const ItemsFileSchema = z.object({
  version: z.string(),
  items: z.array(ItemSchema).min(1),
}).superRefine((data, ctx) => {
  const seen = new Set<string>();
  for (const [i, item] of data.items.entries()) {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: 'custom', message: `Дубликат id: ${item.id}`, path: ['items', i, 'id'] });
    }
    seen.add(item.id);
    if (item.type === 'weapon') {
      if (item.ammoType) {
        const hasAmmo = data.items.some(it => it.type === 'ammo' && it.ammoType === item.ammoType);
        if (!hasAmmo) {
          ctx.addIssue({ code: 'custom', message: `Нет патронов типа ${item.ammoType} для ${item.id}`, path: ['items', i] });
        }
      }
      // weapon.level/range/apCost >= 1 and the sniper/category pairing are
      // already enforced by WeaponItemSchema field constraints.
    }
    if (item.type === 'armor' && item.level < 1) {
      ctx.addIssue({ code: 'custom', message: `armor.level >= 1: ${item.id}`, path: ['items', i, 'level'] });
    }
  }
});

export type Item = z.infer<typeof ItemSchema>;
export type WeaponItem = z.infer<typeof WeaponItemSchema>;
export type ArmorItem = z.infer<typeof ArmorItemSchema>;
export type ItemsFile = z.infer<typeof ItemsFileSchema>;
