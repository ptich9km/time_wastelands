// Stage 5b: battle formulas — pure functions, all RNG is injected.
// No actions, no map, no AI (steps 5c–5e, 6).

import type { Effect, HexCoord, Participant, Position, Zone, ZoneHpMap } from './state';
import { hexEquals, hexNeighbors, hexToPixel } from './hex';
import type {
  HitConfig,
  PerConfig,
  DamageConfig,
  ArmorConfig,
  PenetrationConfig,
  DistanceConfig,
  XpConfig,
  BurstConfig,
} from '../../schemas/battle_config';
import type { LevelTable } from '../../schemas/level_table';
import { recalcDerivedStats } from '../entities/character';

export type Rng = () => number; // 0 <= rng() < 1

// v0.2-B1a: perk-derived flat modifiers. Mobs never carry perks, so both
// objects are optional and default to zero.
export interface AttackerBonus {
  hitBonusFlat?: number;
}

export interface TargetBonus {
  dodgeBonusFlat?: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

// v0.5-fix: the accuracy ratio (PER / AGI) used to be a pure multiplier, so a
// character created with PER 0 had a 0% chance at every distance and only the
// clampMin floor (5%) kept shots possible at all. The ratio now never drops
// below this share, so dumping perception hurts but does not lock the character
// out of shooting.
const MIN_ACCURACY_RATIO = 0.2;

// --- Hit ---

export interface HitChanceParams {
  perAttacker: number;
  agiTarget: number;
  zone: 'head' | 'torso' | 'arms' | 'legs';
  distanceHexes: number; // >= 0; 0 = same hex
  weapon: { range: number; spread: number; sniper: boolean };
  positionAttacker: Position;
  positionTarget: Position;
  coverTarget: boolean;
  config: HitConfig;
  // Stage 10a: PER extends the effective range used by the distance modifier.
  perConfig: PerConfig;
  // Sniper falloff lives in config.distance.sniper of battle.json — passed separately.
  sniperConfig: DistanceConfig['sniper'];
  // Stage 9: weapon skill accuracy bonus (0..10), additive on the final chance.
  weaponSkillBonus?: number;
  // v0.2-A1: percentage-point modifiers from limb effects.
  attackerHitPenalty?: number;
  targetDodgePenalty?: number;
  // v0.2-A3: hit angle relative to the target's facing. A back hit disables
  // the target's dodge (agility); position and limb-effect modifiers still apply.
  angle?: ArmorAngle;
  // v0.2-B1a: perk modifiers. `hitBonusFlat` is added to the chance in
  // percentage points; `dodgeBonusFlat` is subtracted from it. A back hit
  // bypasses dodge entirely, so the target bonus does not apply there either.
  // v0.2-B2a: profession modifiers are summed into the same flat bonuses.
  attackerBonuses?: AttackerBonus;
  targetBonuses?: TargetBonus;
  professionBonuses?: { hitBonusFlat?: number };
}

export interface HitChanceResult {
  chance: number;
  effectiveRange: number;
  distanceMod: number;
  zoneMod: number;
  positionMod: number;
  coverMod: number;
  pointBlank: boolean;
  // v0.2-A3: agility actually used against the shot (0 on a back hit).
  dodgeTarget: number;
}

export function hitChance(params: HitChanceParams): HitChanceResult {
  const { config, weapon } = params;
  const pointBlank = params.distanceHexes <= config.pointBlankHexes;

  // Stage 10a: PER lengthens the range curve for both mobs and the player.
  const effectiveRange =
    weapon.range + Math.floor(params.perAttacker / params.perConfig.rangeBonusPerPoint);

  // Linear distance modifier:
  //  - normal weapon: 1.0 at 1 hex → spread/100 at `effectiveRange` hexes, plateau beyond.
  //  - sniper (v1.32): full accuracy (`sniper.pointBlank`) up to
  //    `sniper.plateauAt` × effectiveRange, then falls to spread/100 at
  //    effectiveRange and stays there. This keeps snipers reliable at mid
  //    range while preserving spread as their long-range limit.
  //  - distance 0 (same hex) → 1.0.
  const minMod = weapon.spread / 100;
  let distanceMod: number;
  if (params.distanceHexes <= 0) {
    distanceMod = 1.0;
  } else if (weapon.sniper) {
    // v1.32: a sniper keeps full accuracy through `plateauAt` of its
    // effective range, then drops toward spread/100 at the effective range
    // limit and stays at that plateau beyond it. The old curve started at
    // sniper.pointBlank = 0.1 at one hex, making mid-range shots (2-5 hexes)
    // far worse than a pistol before it ever reached spread.
    const fullUntil = Math.max(1, params.sniperConfig.plateauAt * effectiveRange);
    const fullMod = params.sniperConfig.pointBlank;
    if (params.distanceHexes <= fullUntil) {
      distanceMod = fullMod;
    } else if (params.distanceHexes >= effectiveRange) {
      distanceMod = minMod;
    } else {
      const span = Math.max(1e-6, effectiveRange - fullUntil);
      distanceMod =
        fullMod +
        (minMod - fullMod) *
          ((params.distanceHexes - fullUntil) / span);
    }
  } else if (params.distanceHexes <= 1) {
    distanceMod = 1.0;
  } else if (params.distanceHexes >= effectiveRange) {
    distanceMod = minMod;
  } else {
    distanceMod =
      1.0 + (minMod - 1.0) * ((params.distanceHexes - 1) / (effectiveRange - 1));
  }

  // v0.2-A3: a shot in the back bypasses dodging. Position (run/cover) and
  // limb effects (leg_broken/concussion) are not dodge and keep working.
  const dodgeTarget = params.angle === 'back' ? 0 : params.agiTarget;
  const pointBlankComfort =
    pointBlank &&
    (params.positionAttacker === 'stand' || params.positionAttacker === 'crouch') &&
    !params.coverTarget &&
    (params.positionTarget === 'stand' || params.positionTarget === 'crouch');
  // Point blank guarantees a hit on the target, but aiming at a small zone
  // still carries its accuracy penalty. PER >= AGI no longer removes that
  // penalty entirely; it only improves the normal accuracy ratio.
  const baseRatio = pointBlankComfort
    ? 1
    : Math.max(params.perAttacker / Math.max(dodgeTarget, 1), MIN_ACCURACY_RATIO);
  const zoneMod = config.zoneMods[params.zone];
  const effectiveDistanceMod = pointBlankComfort ? 1 : distanceMod;

  const posA = config.positionMods[params.positionAttacker];
  const posT = config.positionMods[params.positionTarget];
  const positionMod = 1 + (posA.selfPenalty + posT.enemyPenalty) / 100;
  const coverMod = params.coverTarget ? 1 + config.coverBonus / 100 : 1.0;

  const effectMod =
    (params.targetDodgePenalty ?? 0) - (params.attackerHitPenalty ?? 0);
  const perkMod =
    (params.attackerBonuses?.hitBonusFlat ?? 0) +
    (params.professionBonuses?.hitBonusFlat ?? 0) -
    (params.angle === 'back' ? 0 : (params.targetBonuses?.dodgeBonusFlat ?? 0));
  const chance = clamp(
    100 * baseRatio * zoneMod * effectiveDistanceMod * positionMod * coverMod +
      (params.weaponSkillBonus ?? 0) +
      effectMod +
      perkMod,
    config.clampMin,
    config.clampMax,
  );
  return {
    chance,
    effectiveRange,
    distanceMod: effectiveDistanceMod,
    zoneMod,
    positionMod,
    coverMod,
    pointBlank,
    dodgeTarget,
  };
}

// --- Burst fire (v0.2-A4) ---

/**
 * Accuracy penalty in percentage points for a shot inside a burst.
 * The first shot (index 0) has no penalty; every next shot adds
 * `accuracyPenaltyPerShot` (5, 10, 15, ...).
 */
export function burstAccuracyPenalty(burstIndex: number, config: BurstConfig): number {
  if (burstIndex <= 0) return 0;
  return burstIndex * config.accuracyPenaltyPerShot;
}

// --- Damage ---

export function rollDamage(params: {
  weaponDamage: { min: number; max: number };
  ammoBonus: number; // 0 if no ammo loaded
  rng: Rng;
}): number {
  const { min, max } = params.weaponDamage;
  const rolled = min + Math.floor(params.rng() * (max - min + 1));
  return rolled + params.ammoBonus;
}

export function rollCrit(params: {
  intel: number;
  config: DamageConfig;
  rng: Rng;
  // v0.2-B1a: flat percentage points from perks (player only).
  critChanceFlat?: number;
}): boolean {
  const chance =
    (params.config.critChanceBase +
      params.intel * params.config.critChancePerIntel +
      (params.critChanceFlat ?? 0)) /
    100;
  return params.rng() < chance;
}

export function applyCrit(damage: number, config: DamageConfig): number {
  return Math.round(damage * config.critMultiplier);
}

// --- Armor ---

// v0.2-A2: armor effectiveness depends on the attacker's angle relative to the
// target's facing. `facing` is a hex direction index (0 = E, 1 = NE, 2 = NW,
// 3 = W, 4 = SW, 5 = SE).
export type ArmorAngle = 'front' | 'side' | 'back';

/**
 * Angle of an incoming hit. Adjacent attackers use the exact hex direction;
 * distant attackers are approximated by their pixel angle rounded to the six
 * hex directions. Same hex is always a point-blank front hit.
 */
export function getArmorAngle(params: {
  attackerHex: HexCoord;
  targetHex: HexCoord;
  targetFacing: number;
}): ArmorAngle {
  const { attackerHex, targetHex, targetFacing } = params;
  if (hexEquals(attackerHex, targetHex)) return 'front';

  let attackDir: number;
  const exact = hexNeighbors(targetHex).findIndex((n) => hexEquals(n, attackerHex));
  if (exact >= 0) {
    attackDir = exact;
  } else {
    // Approximate direction from the pixel-space vector. Screen y grows
    // downwards, so E = 0°, SE = 60°, SW = 120°, W = 180°, NW = -120°,
    // NE = -60°; negating maps it back to the E, NE, NW, W, SW, SE order.
    const targetPx = hexToPixel(targetHex, 1);
    const attackerPx = hexToPixel(attackerHex, 1);
    const angleDeg =
      (Math.atan2(attackerPx.y - targetPx.y, attackerPx.x - targetPx.x) * 180) / Math.PI;
    attackDir = ((Math.round(-angleDeg / 60) % 6) + 6) % 6;
  }

  const diff = ((attackDir - targetFacing) % 6 + 6) % 6;
  if (diff === 3) return 'back';
  if (diff === 2 || diff === 4) return 'side';
  return 'front'; // diff 0, 1 or 5 — within 60° of the facing direction
}

// Returns absorbed percentage, 0..config.maxAbsorb.
export function armorAbsorb(params: {
  armorValue: number; // Y
  weaponLevel: number; // X
  angle?: ArmorAngle; // v0.2-A2, default 'front'
  config: ArmorConfig;
  // v0.2-B1c-fix: flat armor from perks (player only). Mobs always pass 0.
  armorBonusFlat?: number;
  // v0.2-B2a: flat armor from the player's profession.
  professionBonuses?: { armorBonusFlat?: number };
  // v0.2-B3: flat armor earned by the armor skill, already scaled by
  // skills.armor.bonusPerLevel (5 armor points per skill level).
  armorSkillBonus?: number;
}): number {
  const { config } = params;
  const effectiveArmor =
    params.armorValue +
    (params.armorBonusFlat ?? 0) +
    (params.professionBonuses?.armorBonusFlat ?? 0) +
    (params.armorSkillBonus ?? 0);
  let absorb: number;
  if (params.weaponLevel <= 6) {
    absorb = (effectiveArmor * config.formulaUpTo6.mult50) / config.formulaUpTo6.cap;
  } else {
    const denom = config.formulaAbove6.coef * params.weaponLevel - config.formulaAbove6.offset;
    // Zero/negative denominator: the armor is effectively "infinite" at this weapon level.
    absorb = denom <= 0 ? config.maxAbsorb : (effectiveArmor * config.formulaAbove6.mult50) / denom;
  }
  absorb = clamp(absorb, 0, config.maxAbsorb);
  // Stage 10a: linear diminishing returns above the 50% threshold, e.g. 80 → 65.
  if (absorb > config.diminishingAfter) {
    absorb =
      config.diminishingAfter +
      (absorb - config.diminishingAfter) * config.diminishingFactor;
  }
  // v0.2-A2: diminishing returns are an armor property and apply first; the
  // angle multiplier is positional and applies to the resulting value.
  const angleMult = config.angleMult[params.angle ?? 'front'];
  absorb = Math.round(absorb * angleMult * 1e6) / 1e6;
  return clamp(absorb, 0, config.maxAbsorb);
}

export function damageAfterArmor(params: {
  damage: number; // base after crit, before armor
  absorb: number; // percentage 0..maxAbsorb
  config: DamageConfig;
}): number {
  const final = params.damage * (1 - params.absorb / 100);
  return Math.max(Math.round(final), params.config.minDamage);
}

// --- Penetration ---

export function rollPenetration(params: { pen: number; rng: Rng }): boolean {
  return params.rng() < params.pen / 100;
}

export function damageWithPenetration(params: {
  baseDamage: number; // before armor, after crit
  absorb: number; // percentage
  penetrated: boolean;
  config: PenetrationConfig;
  damageConfig: DamageConfig;
}): number {
  const { baseDamage, absorb } = params;
  const ordinary = baseDamage * (1 - absorb / 100);
  let final: number;
  if (!params.penetrated || absorb > params.config.ignoredAbove) {
    final = ordinary;
  } else if (absorb < params.config.fullDamageBelow) {
    final = baseDamage; // full damage
  } else if (absorb <= params.config.linearTo) {
    const bonus = baseDamage - ordinary; // = baseDamage × absorb/100
    const penalty =
      (absorb - params.config.linearFrom) / (params.config.linearTo - params.config.linearFrom);
    final = ordinary + bonus * (1 - penalty);
  } else {
    final = ordinary;
  }
  return Math.max(Math.round(final), params.damageConfig.minDamage);
}

// --- Limb zones (v0.2-A1) ---

// Small independent chance to cripple an arm/leg before its zone HP reaches 0.
export const LIMB_BREAK_CHANCE = 0.05;
export const CONCUSSION_HIT_PENALTY = 30;
export const ARM_BROKEN_HIT_PENALTY = 20;
export const ARM_BROKEN_RANGE_MULTIPLIER = 0.5;
export const ARM_BROKEN_MELEE_DAMAGE_MULTIPLIER = 0.5;
export const LEG_BROKEN_DODGE_PENALTY = 40;
export const LEG_BROKEN_MOVE_COST_MULTIPLIER = 1.5;

export function initialZoneHp(hpMax: number, torsoHp = hpMax): ZoneHpMap {
  const scale = (mult: number): number => Math.max(1, Math.round(hpMax * mult));
  const head = scale(0.6);
  const limbs = scale(0.4);
  const torsoMax = Math.max(1, Math.round(hpMax));
  return {
    head: { hp: head, hpMax: head },
    torso: { hp: Math.max(0, Math.min(Math.round(torsoHp), torsoMax)), hpMax: torsoMax },
    arms: { hp: limbs, hpMax: limbs },
    legs: { hp: limbs, hpMax: limbs },
  };
}

export function hasEffect(effects: Effect[], id: string): boolean {
  return effects.some((e) => e.id === id);
}

export function effectNumber(effects: Effect[], key: string): number {
  return effects.reduce((sum, e) => {
    const value = e.payload?.[key];
    return sum + (typeof value === 'number' ? value : 0);
  }, 0);
}

export function effectMultiplier(effects: Effect[], key: string): number {
  return effects.reduce((best, e) => {
    const value = e.payload?.[key];
    return typeof value === 'number' ? Math.max(best, value) : best;
  }, 1);
}

export function effectMinMultiplier(effects: Effect[], key: string): number {
  return effects.reduce((lowest, e) => {
    const value = e.payload?.[key];
    return typeof value === 'number' ? Math.min(lowest, value) : lowest;
  }, 1);
}

export interface ZoneDamageOptions {
  breakChance?: number;
  rng?: Rng;
}

export interface ZoneDamageResult {
  newParticipant: Participant;
  zoneBroke: boolean;
  instantBreak?: boolean;
  effect?: Effect;
}

/**
 * Pure hybrid zone-damage application. Every hit reduces both the target zone
 * and the participant's life HP; the torso zone mirrors the life HP. A zone at
 * 0 applies its debuff only while the participant is still alive.
 */
export function applyZoneDamage(
  participant: Participant,
  zone: Zone,
  damage: number,
  options: ZoneDamageOptions = {},
): ZoneDamageResult {
  const amount = Math.max(0, Math.round(damage));
  const current = participant.zoneHp[zone];
  const nextZoneHp = { ...current };
  const next: Participant = {
    ...participant,
    zoneHp: { ...participant.zoneHp, [zone]: nextZoneHp },
    effects: [...participant.effects],
  };

  const nextLife = Math.max(0, participant.hp - amount);
  next.hp = nextLife;
  nextZoneHp.hp = Math.max(0, current.hp - amount);
  // The torso is the life bar: keep it equal to the current HP after any hit.
  next.zoneHp.torso.hp = nextLife;

  const dead = nextLife <= 0;
  let zoneBroke = current.hp > 0 && nextZoneHp.hp === 0;
  let instantBreak = false;

  if (
    !dead &&
    !zoneBroke &&
    current.hp > 0 &&
    (zone === 'arms' || zone === 'legs') &&
    options.rng &&
    (options.breakChance ?? 0) > 0 &&
    options.rng() < (options.breakChance ?? 0)
  ) {
    zoneBroke = true;
    instantBreak = true;
    nextZoneHp.hp = 0;
  }

  if (!zoneBroke || dead) {
    return {
      newParticipant: next,
      zoneBroke,
      ...(instantBreak ? { instantBreak: true } : {}),
    };
  }

  const effect =
    zone === 'head'
      ? {
          id: 'concussion',
          kind: 'debuff' as const,
          ttlRounds: 3,
          payload: { hitPenalty: CONCUSSION_HIT_PENALTY },
        }
      : zone === 'arms'
        ? {
            id: 'arm_broken',
            kind: 'debuff' as const,
            ttlRounds: 999,
            payload: {
              hitPenalty: ARM_BROKEN_HIT_PENALTY,
              rangeMultiplier: ARM_BROKEN_RANGE_MULTIPLIER,
              meleeDamageMultiplier: ARM_BROKEN_MELEE_DAMAGE_MULTIPLIER,
            },
          }
        : {
            id: 'leg_broken',
            kind: 'debuff' as const,
            ttlRounds: 999,
            payload: {
              dodgePenalty: LEG_BROKEN_DODGE_PENALTY,
              moveCostMultiplier: LEG_BROKEN_MOVE_COST_MULTIPLIER,
            },
          };

  if (!next.effects.some((e) => e.id === effect.id)) {
    next.effects.push(effect);
    return {
      newParticipant: next,
      zoneBroke: true,
      ...(instantBreak ? { instantBreak: true } : {}),
      effect,
    };
  }
  return {
    newParticipant: next,
    zoneBroke: true,
    ...(instantBreak ? { instantBreak: true } : {}),
  };
}

// --- XP ---

export function xpForKill(params: {
  mobHp: number;
  mobLevel: number;
  playerLevel: number;
  config: XpConfig;
  // v0.2-B1a: player XP multiplier from perks (mobs never have one).
  xpBonusMult?: number;
}): number {
  const diff = params.mobLevel - params.playerLevel;
  const mod = clamp(
    1 + diff * params.config.levelDiffMod,
    params.config.levelDiffClampMin,
    params.config.levelDiffClampMax,
  );
  return Math.floor(
    params.mobHp * params.config.perHpBase * mod * (params.xpBonusMult ?? 1),
  );
}

export function xpToNextLevel(params: {
  level: number;
  config: XpConfig;
  // v0.12: optional table-driven thresholds. Rows without `xp` keep the
  // legacy linear curve so old fixtures and tests stay valid.
  levelTable?: LevelTable;
}): number {
  const row = params.levelTable?.levels.find((entry) => entry.level === params.level);
  if (row?.xp !== undefined) return row.xp;
  return params.config.basePerLevel * params.level;
}

// --- Level up ---

export interface LevelableCharacter {
  str: number;
  agi: number;
  int: number;
  end: number;
  per: number;
  intel: number;
  hp: number;
  hpMax: number;
  apMax: number;
  level: number;
  // Stage 9: accumulated perk points (replaced from level_table on level up).
  perkPoints: number;
  // v0.8: free stat points from level-ups; stats no longer auto-grow.
  statPoints: number;
}

/** TZ gives distributable stat points per level; 12/level reaches the level-22 reference budget. */
export const STAT_POINTS_PER_LEVEL = 12;

export function applyLevelUp(params: {
  character: LevelableCharacter;
  newLevel: number;
  levelTable: LevelTable;
  // v0.2-B1a-fix: flat perk bonuses must survive a level up, because hp_max
  // and ap_max are persisted already including them.
  // v0.2-B2a: profession flat bonuses must survive it as well.
  perkBonuses?: { maxHpFlat?: number; apFlat?: number };
  professionBonuses?: { maxHpFlat?: number; apFlat?: number };
}): { character: LevelableCharacter; leveled: boolean; oldLevel: number } {
  const { character, newLevel, levelTable } = params;
  const oldLevel = character.level;
  if (newLevel <= character.level) {
    return { character, leveled: false, oldLevel };
  }
  const row = levelTable.levels.find((l) => l.level === newLevel);
  if (!row) {
    throw new Error(`level_table: нет строки для уровня ${newLevel}`);
  }
  // v0.4: the table is a reference build, not an absolute stat sheet. The
  // character gets the table's increments on top of its own stats, so a custom
  // creation allocation survives levelling. With the default build this yields
  // exactly the table row (the tests pin that).
  // v0.8 TZ progression: the table is a reference build, not an automatic
  // stat sheet. Level-ups hand out free points and the player spends them.
  const previous = levelTable.levels.find((l) => l.level === character.level);
  const stats = {
    str: character.str,
    agi: character.agi,
    int: character.int,
    end: character.end,
    per: character.per,
    intel: character.intel,
  };
  // Level up fully restores HP, so the input HP is the new base maximum.
  const derived = recalcDerivedStats(
    { end: stats.end, hp_current: 0, hp_max: 0, ap_max: 0 },
    {
      maxHpFlat: params.perkBonuses?.maxHpFlat ?? 0,
      apFlat: params.perkBonuses?.apFlat ?? 0,
    },
    {
      maxHpFlat: params.professionBonuses?.maxHpFlat ?? 0,
      apFlat: params.professionBonuses?.apFlat ?? 0,
    },
  );
  return {
    character: {
      ...character,
      str: stats.str,
      agi: stats.agi,
      int: stats.int,
      end: stats.end,
      per: stats.per,
      intel: stats.intel,
      hpMax: derived.hp_max,
      apMax: derived.ap_max,
      hp: derived.hp_max, // HP is fully restored on level up (MVP)
      level: row.level,
      // The table stores the cumulative level grant. Add only this level's
      // increment to the unspent pool: replacing it would refund perks the
      // player already spent and erase mission-granted bonus points.
      perkPoints:
        character.perkPoints +
        (row.perkPoints - (previous?.perkPoints ?? 0)),
      statPoints:
        (character.statPoints ?? 0) +
        STAT_POINTS_PER_LEVEL * (row.level - character.level),
    },
    leveled: true,
    oldLevel,
  };
}
