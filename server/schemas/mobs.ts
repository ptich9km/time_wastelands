import { z } from 'zod';
import { IdSchema, I18nKey, LootEntrySchema } from './common';

// v0.5 battle depth: reusable role profiles. Aggressive/coward remain for the
// old data; new mobs should use one of the role names.
export const AIProfileSchema = z.enum([
  'aggressive',
  'coward',
  'brute',
  'skirmisher',
  'pack',
  'support',
  // v1.93: hold-ground ranged (activity allies). No approach, no retreat.
  'guard',
]);

// Mob stats: every stat is at least 1 — a mob cannot be without
// marksmanship (per) or intellect (intel).
export const MobStatsSchema = z.object({
  str: z.number().int().min(1).max(80),
  agi: z.number().int().min(1).max(80),
  int: z.number().int().min(1).max(80),
  end: z.number().int().min(1).max(80),
  per: z.number().int().min(1).max(80),
  intel: z.number().int().min(1).max(80),
});

export const MobAttackSchema = z.object({
  min: z.number().int().min(0),
  max: z.number().int().min(0),
  pen: z.number().int().min(0).max(100),  // armor penetration %
  range: z.number().int().min(1),         // hexes; 1 = melee
  // Reach > 1 that is still a bite/claw (e.g. a hound lunge), not a shot:
  // the AI closes in instead of kiting and the client plays a melee swipe.
  melee: z.boolean().optional(),
  // v0.44: human NPCs inherit the burst count of their actual weapon.
  burst: z.number().int().min(1).max(10).optional(),
  // v0.99: physical by default; robots/energy users hit ER, spores hit RR.
  damageType: z.enum(['physical', 'energy', 'radiation']).optional(),
}).refine(a => a.max >= a.min, 'attack.max >= attack.min');

export const MobLootSchema = z.object({
  // v0.3: a mob can carry more than one guaranteed drop (e.g. ammo + tag).
  guaranteed: z.array(LootEntrySchema).default([]),
  rare: z.array(LootEntrySchema).default([]),
});

// v0.5-fix: generated human actors carry real armour into battle. Ordinary
// mobs leave it unset.
export const MobEquipmentSchema = z.object({
  weaponId: z.string().nullable().optional(),
  armor: z.object({
    head: z.string().nullable(),
    torso: z.string().nullable(),
    arms: z.string().nullable(),
    legs: z.string().nullable(),
  }),
});

// v0.5 battle depth: telegraphed mob actions. The engine resolves the queued
// action on the following enemy turn; the player can move out or interrupt it.
// v1.66: finite NPC munitions for launchers and thrown explosives. Bosses may
// have infinite munitions, and those never drop as loot.
export const MobMunitionsSchema = z.object({
  throwables: z.record(z.string(), z.number().int().min(0)).default({}),
  rockets: z.number().int().min(0).default(0),
  infinite: z.boolean().default(false),
});
export type MobMunitions = z.infer<typeof MobMunitionsSchema>;

export const MobAbilityKindSchema = z.enum([
  'slam',
  'aimed_shot',
  'spore_cloud',
  'heal_allies',
  'rally_allies',
  'laser',
]);

export const MobAbilitySchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey.optional(),
  kind: MobAbilityKindSchema,
  apCost: z.number().int().min(1),
  range: z.number().int().min(1),
  cooldown: z.number().int().min(0).default(0),
  damageMult: z.number().positive().default(1),
  radius: z.number().int().min(0).max(3).default(0),
  telegraph: z.boolean().default(true),
  // The ability is only considered below this HP percentage.
  belowHpPct: z.number().min(0).max(100).default(100),
  // Boss phase that unlocks this action; 0 means it is always available.
  phase: z.number().int().min(0).max(9).default(0),
  // Healing amount for heal_allies; ignored by damaging abilities.
  heal: z.number().int().min(0).default(0),
  // AP granted by rally_allies and its buff duration.
  apBonus: z.number().int().min(0).default(0),
  buffTtl: z.number().int().min(1).default(2),
  // v1.07 robot laser: while the telegraphed beam is cooling down the robot
  // fires a short direct beam with no telegraph at this range/multiplier.
  shortRange: z.number().int().min(1).optional(),
  shortDamageMult: z.number().positive().default(0.55),
  // Width 0 is a one-hex line; 1 widens the beam by one hex to each side.
  width: z.number().int().min(0).max(2).default(0),
  // Full laser rounds spent aiming before the beam resolves.
  chargeRounds: z.number().int().min(1).max(3).default(1),
  // STM32-style piercing beams keep going past the first target.
  pierce: z.boolean().default(false),
  // Orange Pi-style support lock: hit targets carry a laser mark that boosts
  // the next laser hit against them.
  markTarget: z.boolean().default(false),
  effect: z.object({
    kind: z.enum(['stun', 'bleed', 'poison']),
    ttlRounds: z.number().int().min(1),
  }).optional(),
});

export const EliteConfigSchema = z.object({
  hpMult: z.number().positive().default(2),
  dmgMult: z.number().positive().default(2),
  xpMult: z.number().positive().default(2),
  rareChanceBonus: z.number().min(0).max(1).default(0.15),
});

export const MobSchema = z.object({
  id: IdSchema,
  nameKey: I18nKey,
  descriptionKey: I18nKey.optional(),
  iconImage: z.string().min(1).optional(),
  // v0.12: high-level mobs reuse an existing paid sprite/atlas instead of
  // requiring a new animation. The client resolves this alias before the
  // generic `<refId>.png` fallback.
  spriteId: IdSchema.optional(),
  level: z.number().int().min(1).max(50),
  hp: z.number().int().min(1),
  // v1.57: flat HP bonus so hpMax === calcHpMax(stats.end) + hpBonus.
  // Optional for hand-built test fixtures; loaded data always carries it.
  hpBonus: z.number().int().optional(),
  stats: MobStatsSchema,
  attack: MobAttackSchema,
  // v0.5-fix: real armour for human actors; regular mobs omit this.
  equipment: MobEquipmentSchema.optional(),
  ai: AIProfileSchema,
  abilities: z.array(MobAbilitySchema).default([]),
  // v1.66: grenades/molotov/finite rocket ammo for NPC launchers.
  munitions: MobMunitionsSchema.optional(),
  moveAp: z.number().int().min(1).default(4),
  attackAp: z.number().int().min(1).default(8),
  // Kept for compatibility; in v2.0 XP is computed from mob HP.
  xp: z.number().int().min(0).default(0),
  loot: MobLootSchema,
  spawnLevelRange: z.tuple([z.number().int().min(1), z.number().int().min(1)])
    .refine(([a, b]) => b >= a, 'spawnLevelRange: [min, max], max >= min'),
  elite: EliteConfigSchema.optional(),
  tags: z.array(z.string()).default([]),
});

export const MobsFileSchema = z.object({
  version: z.string(),
  mobs: z.array(MobSchema).min(1),
}).superRefine((data, ctx) => {
  const seen = new Set<string>();
  for (const [i, mob] of data.mobs.entries()) {
    if (seen.has(mob.id)) {
      ctx.addIssue({ code: 'custom', message: `Дубликат mob.id: ${mob.id}`, path: ['mobs', i, 'id'] });
    }
    seen.add(mob.id);
    // elite multiplier bounds and attack.range >= 1 are enforced by the
    // field-level schemas above.
  }
});

export type Mob = z.infer<typeof MobSchema>;
export type MobAbility = z.infer<typeof MobAbilitySchema>;
export type MobsFile = z.infer<typeof MobsFileSchema>;
