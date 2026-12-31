// Stage 5b: battle formulas config (data/config/battle.json).

import { z } from 'zod';
import { LootEntrySchema } from './common';

const PositionModsSchema = z.object({
  enemyPenalty: z.number(),
  selfPenalty: z.number(),
  dodge: z.number(),
});

export const HitConfigSchema = z.object({
  clampMin: z.number().min(0).max(100),
  clampMax: z.number().min(0).max(100),
  zoneMods: z.object({
    torso: z.number(),
    arms: z.number(),
    legs: z.number(),
    head: z.number(),
  }),
  positionMods: z.object({
    stand: PositionModsSchema,
    crouch: PositionModsSchema,
    run: PositionModsSchema,
    cover: PositionModsSchema,
  }),
  coverBonus: z.number(),
  pointBlankHexes: z.number().min(0),
}).refine((c) => c.clampMin <= c.clampMax, 'hit.clampMin <= hit.clampMax');

// Stage 10a: every 10 PER points add one hex of effective weapon range.
export const PerConfigSchema = z.object({
  rangeBonusPerPoint: z.number().int().positive(),
});

export const DamageConfigSchema = z.object({
  critChanceBase: z.number().min(0).max(100),
  critChancePerIntel: z.number().min(0),
  critMultiplier: z.number().positive(),
  minDamage: z.number().int().min(0),
});

export const ArmorConfigSchema = z.object({
  formulaAbove6: z.object({
    mult50: z.number().positive(),
    coef: z.number().positive(),
    offset: z.number(),
  }),
  formulaUpTo6: z.object({
    cap: z.number().positive(),
    mult50: z.number().positive(),
  }),
  maxAbsorb: z.number().min(0).max(100),
  // Stage 10a: linear diminishing returns above `diminishingAfter` percent.
  diminishingAfter: z.number().min(0).max(100),
  diminishingFactor: z.number().min(0).max(1),
  // v0.2-A2: armor effectiveness depends on the hit angle.
  angleMult: z.object({
    front: z.number().min(0),
    side: z.number().min(0),
    back: z.number().min(0),
  }),
}).refine((c) => c.diminishingAfter <= c.maxAbsorb, 'armor.diminishingAfter <= maxAbsorb');

// v0.2-B3/B4: skill growth and per-level bonuses (data/config/battle.json → skills).
// v0.5-fix: TZ/Reborn-style scale. A skill is an absolute point pool whose cap
// is `level × pointsPerLevel` (level 1 → 10, level 10 → 100).
//  - Weapon skills are relative to the cap, exactly like TZ: a level-1 character
//    with 10/10 shoots as well as a level-10 one with 100/100, so levelling up
//    raises the cap and the skill must be retrained. `maxBonus` and
//    `maxDamageBonus` describe the effect at a full cap.
//  - Armor and medicine are our own extensions, so they keep the original
//    absolute curve: `bonusPerPoint` per skill point.
export const SkillConfigSchema = z.object({
  pointsPerLevel: z.number().int().min(1),
  // Uses needed for the next point: 1 + floor(value / curveDivisor). Small at
  // the start, huge near the cap.
  curveDivisor: z.number().min(1),
  // Weapon only: accuracy points at a full cap.
  maxBonus: z.number().min(0).default(0),
  // Weapon only: extra share of max damage at a full cap (0.1 = +10%).
  maxDamageBonus: z.number().min(0).default(0),
  // Armor/medicine only: flat effect per skill point (0.5 armor, 0.2 HP).
  // Kept for medicine and old saves; armor now uses armorBonusPerLevel.
  bonusPerPoint: z.number().min(0).default(0),
  // v0.38 armor only: flat armor at a FULL skill cap per character level.
  // A level-10 character with a full cap gets 15 armor, not the old +50 that
  // dwarfed tier-1 gear; a level-1 character gets ~2.
  armorBonusPerLevel: z.number().min(0).default(0),
});

export const SkillsConfigSchema = z.object({
  armor: SkillConfigSchema,
  medicine: SkillConfigSchema,
  weapon: SkillConfigSchema,
  // v0.70: cooking grows from dishes and unlocks recipes by rank.
  cooking: SkillConfigSchema.optional(),
});

export const PenetrationConfigSchema = z.object({
  fullDamageBelow: z.number().min(0).max(100),
  linearFrom: z.number().min(0).max(100),
  linearTo: z.number().min(0).max(100),
  ignoredAbove: z.number().min(0).max(100),
}).refine((c) => c.linearFrom < c.linearTo, 'penetration.linearFrom < linearTo');

export const DistanceConfigSchema = z.object({
  sniper: z.object({
    pointBlank: z.number().min(0).max(1),
    plateauAt: z.number().min(0).max(1),
  }),
});

export const XpConfigSchema = z.object({
  basePerLevel: z.number().int().min(1),
  perHpBase: z.number().min(0),
  levelDiffMod: z.number().min(0),
  levelDiffClampMin: z.number().min(0),
  levelDiffClampMax: z.number().min(0),
}).refine((c) => c.levelDiffClampMin <= c.levelDiffClampMax, 'xp.levelDiffClampMin <= max');

export const HealLimitConfigSchema = z.object({
  startMult: z.number().min(0),
  regenPerRoundMult: z.number().min(0),
});

// v0.2-A4: burst fire. Each shot after the first loses accuracy.
export const BurstConfigSchema = z.object({
  accuracyPenaltyPerShot: z.number().min(0).max(100),
  maxBurst: z.number().int().min(1).max(5),
});

// v0.5: per-instance weapon/armor wear, repair and upgrade tuning.
export const ResourceCostSchema = z.object({
  itemId: z.string().min(1),
  qty: z.number().int().min(0).default(1),
});

// v1.86: graded material costs for city services. A tier-1 vest and a tier-7
// vest used to eat the same single scrap_metal, so repair could never absorb the
// resource flow that high-level combat produces.
export const MaterialBandSchema = z.object({
  /** Character gate that starts this band (`item.requirements.level`). */
  minLevel: z.number().int().min(1),
  repairWeapon: z.array(ResourceCostSchema).min(1),
  repairArmor: z.array(ResourceCostSchema).min(1),
  upgradeSlot: z.array(ResourceCostSchema).min(1),
  plate: z.array(ResourceCostSchema).min(1),
});

export const ItemConditionConfigSchema = z.object({
  shotWearChance: z.number().min(0).max(1),
  meleeWearPerHit: z.number().int().min(0),
  armorWearPerHit: z.number().int().min(0),
  criticalRatio: z.number().min(0).max(1),
  criticalDamageMult: z.number().min(0).max(1),
  // v1.96.2: three-band armor condition on the paper doll. Green (>= worn
  // ratio) has no penalty; yellow is a light armor penalty; red is a heavy
  // one. The weapon jam stays on `criticalRatio` (the red band edge).
  armorWornRatio: z.number().min(0).max(1).default(0.6),
  armorWornMult: z.number().min(0).max(1).default(0.9),
  armorDamagedRatio: z.number().min(0).max(1).default(0.3),
  armorDamagedMult: z.number().min(0).max(1).default(0.5),
  criticalSpreadMult: z.number().min(0).max(1),
  criticalRangePenalty: z.number().int().min(0),
  criticalJamChance: z.number().min(0).max(1),
  repairMaxLoss: z.number().min(0).max(1),
  repairFloorRatio: z.number().min(0).max(1),
  repairCostFactor: z.number().min(0),
  // v0.6-LAN3: city services also consume gathered resources, giving scrap,
  // polymer and similar materials a permanent sink.
  repairResources: z.array(ResourceCostSchema).default([]),
  upgradeResources: z.array(ResourceCostSchema).default([]),
  // v1.86: per-gate overrides; the base arrays above stay as the fallback for
  // configs and tests that do not carry bands.
  materialBands: z.array(MaterialBandSchema).default([]),
  /** Wear points per extra charge of a repair (×1 below the first block). */
  repairWearDivisor: z.number().int().min(1).default(30),
  upgrades: z.object({
    maxLevel: z.number().int().min(1),
    accuracyPerLevel: z.number().min(0),
    magazinePerLevel: z.number().int().min(0),
    rangeMaxLevel: z.number().int().min(0),
    rangePerLevel: z.number().int().min(0),
    damagePerLevel: z.number().min(0),
  }),
});

// Stage 5d: AP costs per action (data/config/battle.json → apCosts).
export const ApCostsSchema = z.object({
  moveStand: z.number().int().min(0),
  moveCrouch: z.number().int().min(0),
  moveRun: z.number().int().min(0),
  setStanceStandCrouch: z.number().int().min(0),
  setStanceCover: z.number().int().min(0),
  setStanceRunEnter: z.number().int().min(0),
  setStanceRunExit: z.number().int().min(0),
  aim: z.number().int().min(0),
  shootLight: z.number().int().min(0),
  shootMedium: z.number().int().min(0),
  shootHeavy: z.number().int().min(0),
  shootSniper: z.number().int().min(0),
  shootMelee: z.number().int().min(0),
  shootFlare: z.number().int().min(0),
  shootEnergy: z.number().int().min(0),
  reloadLight: z.number().int().min(0),
  reloadMedium: z.number().int().min(0),
  reloadHeavy: z.number().int().min(0),
  reloadSniper: z.number().int().min(0),
  reloadFlare: z.number().int().min(0),
  reloadEnergy: z.number().int().min(0),
  useItem: z.number().int().min(0),
  switchWeapon: z.number().int().min(0),
  flee: z.number().int().min(0),
  // v0.6: opening a mine crate on the battlefield.
  openCrate: z.number().int().min(0).default(2),
  // v0.70: gathering a mushroom patch.
  gather: z.number().int().min(0).default(2),
});

// Stage 5e: mob AI profiles (data/config/battle.json → ai).
export const AiProfileConfigSchema = z.object({
  approach: z.boolean(),
  preferZone: z.enum(['head', 'torso', 'arms', 'legs']),
});

export const AiConfigSchema = z.object({
  aggressive: AiProfileConfigSchema,
  coward: AiProfileConfigSchema,
  brute: AiProfileConfigSchema,
  skirmisher: AiProfileConfigSchema,
  pack: AiProfileConfigSchema,
  support: AiProfileConfigSchema,
  // v1.93: hold-ground profile (activity allies) — never retreats, never
  // advances; it only shoots what is already in range.
  guard: AiProfileConfigSchema,
});

// Stage 10a-fix: pack size scales with the location's upper level bound.
export const PackSizeBandSchema = z.object({
  maxLevel: z.number().int().min(1),
  min: z.number().int().min(1),
  max: z.number().int().min(1),
}).refine((b) => b.min <= b.max, 'spawn.packSizeByLevel: min <= max');

// v0.4: golden mobs are a rare palette-swapped variant of any mob. They are
// mutually exclusive with elites: one loot-focused roll, one damage roll.
export const SpawnGoldenConfigSchema = z.object({
  chance: z.number().min(0).max(1),
  hpMult: z.number().positive(),
  dmgMult: z.number().positive(),
  xpMult: z.number().positive(),
  rareChanceBonus: z.number().min(0).max(1),
  // v0.6: a golden mob is a level-scaled money event, not only a rare-loot
  // roll. The range is rolled independently of the mob's own army_tag entry.
  guaranteedArmyTags: z
    .tuple([z.number().int().min(0), z.number().int().min(0)])
    .refine(([min, max]) => max >= min, 'golden.guaranteedArmyTags: max >= min')
    .default([1, 3]),
  // Extra independent rolls on top of the mob's own rare table; weight = percent.
  bonusLoot: z.array(LootEntrySchema).default([]),
});

// Stage 7: mob spawn / encounter tuning (data/config/battle.json → spawn).
export const SpawnConfigSchema = z.object({
  encounterChanceMultiplier: z.number().min(0),
  packMin: z.number().int().min(1),
  packMax: z.number().int().min(1),
  packSizeByLevel: z.array(PackSizeBandSchema).min(1),
  // Global multiplier for generated packs (travel encounters and mines).
  // The UI/engine still caps the final count with maxPackSize.
  packSizeMultiplier: z.number().positive().default(1),
  // Hard cap for generated packs. 12 is the historical limit; 16 is the
  // number of dedicated mob spawn hexes on the 16x8 battlefield.
  maxPackSize: z.number().int().min(1).max(16).default(12),
  soloMin: z.number().int().min(1),
  soloMax: z.number().int().min(1),
  // v0.5 battle depth: mixed role groups are optional for old configs.
  mixedGroupChance: z.number().min(0).max(1).default(0),
  mixedGroupMinLevel: z.number().int().min(1).default(4),
  eliteChance: z.number().min(0).max(1),
  // v1.99.6: bonus loot rolled per defeated elite in an eliteZone location
  // (radium). Weight is a percent chance, same convention as golden.bonusLoot.
  eliteZoneDrop: LootEntrySchema.optional(),
  // Optional so hand-built configs in tests stay valid; spawnConfigGolden()
  // supplies the runtime fallback.
  golden: SpawnGoldenConfigSchema.optional(),
  respawnMinMinutes: z.number().int().min(1),
  respawnMaxMinutes: z.number().int().min(1),
}).refine((c) => c.packMin <= c.packMax, 'spawn.packMin <= packMax')
  .refine((c) => c.packSizeByLevel.every((b, i, all) => i === 0 || all[i - 1].maxLevel < b.maxLevel),
    'spawn.packSizeByLevel: maxLevel must increase')
  .refine((c) => c.soloMin <= c.soloMax, 'spawn.soloMin <= soloMax')
  .refine((c) => c.respawnMinMinutes <= c.respawnMaxMinutes, 'spawn.respawnMinMinutes <= max');

// v0.5 spec-12: thrown accuracy, explosion shrapnel and energy heat.
export const SpecialWeaponsConfigSchema = z
  .object({
    throwAccuracy: z.number().min(0).max(100),
    throwScatterChance: z.number().min(0).max(100),
    energyOverheatShots: z.number().int().min(1),
    energyForcedReloadShots: z.number().int().min(1),
    energyOverheatPenalty: z.number().int().min(0),
    flashHitPenalty: z.number().int().min(0),
    burnDamagePerRound: z.number().int().min(0),
    // v0.37: a rocket is an area weapon even on a direct hit. The direct
    // target takes normal shot damage; every other participant within the
    // radius takes the neighbour share.
    rocketBlast: z
      .object({
        radius: z.number().int().min(0).max(2).default(1),
        neighborDamageMult: z.number().min(0).max(1).default(0.5),
      })
      .default({ radius: 1, neighborDamageMult: 0.5 }),
  })
  .superRefine((cfg, ctx) => {
    // A forced reload at or before the overheat threshold would make the
    // overheat penalty unreachable.
    if (cfg.energyForcedReloadShots <= cfg.energyOverheatShots) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['energyForcedReloadShots'],
        message: 'energyForcedReloadShots must be greater than energyOverheatShots',
      });
    }
  });


// v0.99: combat class mechanics (shotguns, Gauss, energy families, machine guns).
export const ShotgunConfigSchema = z.object({
  closeRangeHexes: z.number().int().min(0).max(6).default(2),
  closeDamageMult: z.number().min(1).max(3).default(1.25),
  farDamageMult: z.number().min(0.1).max(1).default(0.6),
  splashPelletsDivisor: z.number().int().min(1).max(12).default(4),
  maxAdjacentTargets: z.number().int().min(0).max(6).default(2),
  adjacentHitPenalty: z.number().min(0).max(100).default(10),
  limbBreakMult: z.number().min(1).max(10).default(2),
});
export const GaussConfigSchema = z.object({
  unchargedDamageMult: z.number().min(0.1).max(1).default(0.5),
});
export const EnergyFamilyConfigSchema = z.object({
  overheatShots: z.number().int().min(1),
  forcedReloadShots: z.number().int().min(1),
  overheatPenalty: z.number().int().min(0),
  armorPierce: z.number().min(0).max(0.9).default(0),
}).refine((c) => c.forcedReloadShots > c.overheatShots, 'forcedReloadShots > overheatShots');
export const EnergyFamiliesConfigSchema = z.object({
  plasma: EnergyFamilyConfigSchema,
  laser: EnergyFamilyConfigSchema,
  default: EnergyFamilyConfigSchema,
});
export const MachineGunConfigSchema = z.object({
  recoilPenaltyPerShot: z.number().min(0).max(100).default(8),
  suppressionHitPenalty: z.number().int().min(0).max(100).default(10),
  suppressionTtlRounds: z.number().int().min(1).max(5).default(1),
});

export const BattleConfigSchema = z.object({
  hit: HitConfigSchema,
  per: PerConfigSchema,
  damage: DamageConfigSchema,
  armor: ArmorConfigSchema,
  skills: SkillsConfigSchema,
  penetration: PenetrationConfigSchema,
  distance: DistanceConfigSchema,
  xp: XpConfigSchema,
  healLimit: HealLimitConfigSchema,
  burst: BurstConfigSchema,
  itemCondition: ItemConditionConfigSchema,
  apCosts: ApCostsSchema,
  ai: AiConfigSchema,
  spawn: SpawnConfigSchema,
  specialWeapons: SpecialWeaponsConfigSchema,
  shotgun: ShotgunConfigSchema.default({
    closeRangeHexes: 2,
    closeDamageMult: 1.25,
    farDamageMult: 0.6,
    splashPelletsDivisor: 4,
    maxAdjacentTargets: 2,
    adjacentHitPenalty: 10,
    limbBreakMult: 2,
  }),
  gauss: GaussConfigSchema.default({ unchargedDamageMult: 0.5 }),
  energyFamilies: EnergyFamiliesConfigSchema.default({
    plasma: { overheatShots: 3, forcedReloadShots: 5, overheatPenalty: 10, armorPierce: 0 },
    laser: { overheatShots: 4, forcedReloadShots: 6, overheatPenalty: 8, armorPierce: 0.25 },
    default: { overheatShots: 3, forcedReloadShots: 5, overheatPenalty: 10, armorPierce: 0 },
  }),
  machineGun: MachineGunConfigSchema.default({
    recoilPenaltyPerShot: 8,
    suppressionHitPenalty: 10,
    suppressionTtlRounds: 1,
  }),
});

export type HitConfig = z.infer<typeof HitConfigSchema>;
export type PerConfig = z.infer<typeof PerConfigSchema>;
export type DamageConfig = z.infer<typeof DamageConfigSchema>;
export type ArmorConfig = z.infer<typeof ArmorConfigSchema>;
export type SkillConfig = z.infer<typeof SkillConfigSchema>;
export type SkillsConfig = z.infer<typeof SkillsConfigSchema>;
export type PenetrationConfig = z.infer<typeof PenetrationConfigSchema>;
export type DistanceConfig = z.infer<typeof DistanceConfigSchema>;
export type XpConfig = z.infer<typeof XpConfigSchema>;
export type BurstConfig = z.infer<typeof BurstConfigSchema>;
export type ItemConditionConfig = z.infer<typeof ItemConditionConfigSchema>;
export type ApCosts = z.infer<typeof ApCostsSchema>;
export type AiProfileConfig = z.infer<typeof AiProfileConfigSchema>;
export type AiConfig = z.infer<typeof AiConfigSchema>;
export type PackSizeBand = z.infer<typeof PackSizeBandSchema>;
export type SpawnConfig = z.infer<typeof SpawnConfigSchema>;
export type SpawnGoldenConfig = z.infer<typeof SpawnGoldenConfigSchema>;
export type ShotgunConfig = z.infer<typeof ShotgunConfigSchema>;
export type GaussConfig = z.infer<typeof GaussConfigSchema>;
export type EnergyFamilyConfig = z.infer<typeof EnergyFamilyConfigSchema>;
export type EnergyFamiliesConfig = z.infer<typeof EnergyFamiliesConfigSchema>;
export type MachineGunConfig = z.infer<typeof MachineGunConfigSchema>;

// Runtime fallback for configs that predate the golden block (tests, old saves).
export const DEFAULT_SPAWN_GOLDEN: SpawnGoldenConfig = {
  chance: 0.02,
  hpMult: 2,
  dmgMult: 2,
  xpMult: 2.5,
  rareChanceBonus: 0.5,
  guaranteedArmyTags: [1, 3],
  bonusLoot: [],
};

export function spawnConfigGolden(config: SpawnConfig): SpawnGoldenConfig {
  return config.golden ?? DEFAULT_SPAWN_GOLDEN;
}

export type BattleConfig = z.infer<typeof BattleConfigSchema>;
