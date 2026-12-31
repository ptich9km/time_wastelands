// Stage 5d: battle action engine — pure, immutable, RNG is injected.
// No mob AI (5e), no WebSocket / full UI (6), no post-battle inventory sync (6).

import {
  applyCrit,
  applyZoneDamage,
  armorAbsorb,
  burstAccuracyPenalty,
  damageWithPenetration,
  effectMinMultiplier,
  effectMultiplier,
  effectNumber,
  getArmorAngle,
  hasEffect,
  hitChance,
  LIMB_BREAK_CHANCE,
  rollCrit,
  rollDamage,
  rollPenetration,
  xpForKill,
} from './formulas';
import type { ArmorAngle } from './formulas';
import { canMoveTo, hasLineOfSight, hasMeleePath, hasProjectilePath, hasThrowPath, reachableHexes } from './los';
import { decideMobAction, mobAttackAp, mobMoveAp } from './ai';
import { detectionRadius } from './stealth';
import { LASER_MARK_MULT } from './laser';
import {
  MOB_EXPLOSIVE_RADIUS,
  MOB_EXPLOSIVE_DAMAGE_MULT,
  MOB_GRENADE_COOLDOWN,
  MOB_ROCKET_COOLDOWN,
  isLauncherItem,
  mobExplosiveActionCost,
  mobRocketReloadCost,
} from './mob-munitions';
import { hexDistance, hexEquals, hexKey, hexNeighbors, type HexCoord } from './hex';
import {
  attackDamageComponents,
  energyFamilyOf,
  weaponDamageComponents,
  type DamageComponent,
} from './damage-types';
import type {
  AreaEffect,
  BattleLogEntry,
  BattleLogType,
  BattleState,
  Effect,
  Participant,
} from './state';
import { pendingAbilitiesOf, sideOf } from './state';
import type { Action, ActionResult, ActionError, Zone } from './actions';
import type { ApCosts, BattleConfig } from '../../schemas/battle_config';
import { spawnConfigGolden } from '../../schemas/battle_config';
import type { Item } from '../../schemas/items';
import type { Mob } from '../../schemas/mobs';
import type { InventoryRow } from '../../db/inventory-repo';
import {
  armorConditionValue,
  effectiveWeapon,
  isCriticalCondition,
  weaponAccuracyBonus,
  type ItemCondition,
} from '../items/condition';
import type { Ability } from '../../schemas/abilities';
import type { PerkBonuses } from '../entities/perk';
import type { ProfessionBonuses } from '../entities/profession';
import { ammoRoundCount, bestAmmoBonuses } from '../items/ammo';
import { t, type Lang } from '../../i18n';
import {
  defaultInfluencePayload,
  influenceLogKey,
  influenceTicks,
  isStunned,
  type InfluenceKind,
} from './influences';

const PLAYER_ID = 'player';
const AIM_BONUS = 15;
// Telegraphed attacks show their target area a turn in advance, so they hit
// twice as hard if the victim stays inside the marked zone. Telegraphed
// healing uses the same doubled support multiplier.
const TELEGRAPH_DAMAGE_MULT = 2;
const TELEGRAPH_HEAL_MULT = 2;

// v0.6: inclusive integer roll for perk ranges ("1-2 damage").
function randomBetween(min: number, max: number, rng: () => number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function nowIso(): string {
  return new Date().toISOString();
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

type WeaponItem = Extract<Item, { type: 'weapon' }>;
const SHOOT_COST_KEY: Record<WeaponItem['weaponCategory'], keyof ApCosts> = {
  light: 'shootLight',
  medium: 'shootMedium',
  heavy: 'shootHeavy',
  sniper: 'shootSniper',
  melee: 'shootMelee',
  flare: 'shootFlare',
  energy: 'shootEnergy',
};

function reloadCostKey(category: WeaponItem['weaponCategory']): keyof ApCosts {
  switch (category) {
    case 'medium':
      return 'reloadMedium';
    case 'heavy':
      return 'reloadHeavy';
    case 'sniper':
      return 'reloadSniper';
    case 'flare':
      return 'reloadFlare';
    case 'energy':
      return 'reloadEnergy';
    case 'light':
    case 'melee':
      return 'reloadLight';
  }
}

type AmmoChoice = NonNullable<Participant['ammoChoices']>[number];

function buildAmmoChoices(
  player: Pick<Participant, 'ammoPoolsByItem' | 'ammoChoiceId'>,
  items: Item[],
  ammoType: string,
): AmmoChoice[] {
  const pools = player.ammoPoolsByItem ?? {};
  return items
    .filter(
      (item): item is Extract<Item, { type: 'ammo' }> =>
        item.type === 'ammo' && item.ammoType === ammoType,
    )
    .map((item) => ({
      itemId: item.id,
      nameKey: item.nameKey,
      ammoType,
      rounds: pools[item.id] ?? 0,
      damageBonus: item.damageBonus ?? 0,
      penBonus: item.penBonus ?? 0,
    }))
    .filter((choice) => choice.rounds > 0 || choice.itemId === player.ammoChoiceId)
    .sort(
      (a, b) =>
        b.damageBonus + b.penBonus - (a.damageBonus + a.penBonus) ||
        b.rounds - a.rounds ||
        a.itemId.localeCompare(b.itemId),
    );
}

// v0.21: one place consumes rounds from both the caliber total and the actual
// ammo item, so AP rounds are not spent by ordinary shots.
function consumeAmmoRounds(player: Participant, ammoType: string | undefined, shots: number): void {
  if (!ammoType || shots <= 0) return;
  if (player.ammoPools) {
    player.ammoPools[ammoType] = Math.max(0, (player.ammoPools[ammoType] ?? 0) - shots);
  }
  const choiceId = player.ammoChoiceId;
  if (choiceId && player.ammoPoolsByItem) {
    player.ammoPoolsByItem[choiceId] = Math.max(
      0,
      (player.ammoPoolsByItem[choiceId] ?? 0) - shots,
    );
  }
  const choice = player.ammoChoices?.find((entry) => entry.itemId === choiceId);
  if (choice) choice.rounds = Math.max(0, choice.rounds - shots);
}

function findWeapon(items: Item[], weaponId: string | null): WeaponItem | null {
  if (!weaponId) return null;
  const item = items.find((i) => i.id === weaponId);
  return item && item.type === 'weapon' ? item : null;
}

function conditionForRow(row: InventoryRow, item: Item): ItemCondition | undefined {
  if (item.type !== 'weapon' && item.type !== 'armor') return undefined;
  const base = item.durability;
  const max = row.durabilityMax ?? base;
  return {
    current: row.durability ?? max,
    max,
    base,
    accuracy: row.upgradeAccuracy,
    magazine: row.upgradeMagazine,
    range: row.upgradeRange,
    damage: row.upgradeDamage,
  };
}

// A switch loads the new gun from the loose ammo pool. The magazine already
// loaded in the old gun is intentionally not duplicated into the pool.
function loadoutForWeapon(
  row: InventoryRow,
  weapon: WeaponItem,
  inventory: InventoryRow[],
  items: Item[],
  ammoPools?: Record<string, number>,
  ammoPoolsByItem?: Record<string, number>,
) {
  const condition = conditionForRow(row, weapon);
  if (weapon.charges === undefined || !weapon.ammoType) {
    return {
      condition,
      weaponCharges: undefined,
      ammoReserve: undefined,
      ammoTotal: undefined,
      ammoBonus: 0,
      ammoPenBonus: 0,
      ammoChoiceId: undefined,
      ammoChoices: [],
    };
  }
  let ammoTotal = 0;
  for (const ammoRow of inventory) {
    if (ammoRow.equippedSlot !== null) continue;
    const ammo = items.find((item) => item.id === ammoRow.itemId);
    if (ammo?.type === 'ammo' && ammo.ammoType === weapon.ammoType) {
      ammoTotal += ammoRoundCount(ammoRow, ammo.charges);
    }
  }
  if (ammoPools) ammoTotal = ammoPools[weapon.ammoType] ?? 0;
  const capacity = weapon.charges + (condition?.magazine ?? 0);
  const perItemMatchesCaliber =
    !ammoPools ||
    items
      .filter(
        (item): item is Extract<Item, { type: 'ammo' }> =>
          item.type === 'ammo' && item.ammoType === weapon.ammoType,
      )
      .reduce((sum, item) => sum + (ammoPoolsByItem?.[item.id] ?? 0), 0) ===
      (ammoPools[weapon.ammoType] ?? 0);
  if (ammoPoolsByItem && perItemMatchesCaliber) {
    // v0.21: per-item pools are the source of truth after a weapon switch.
    const pseudo = {
      ammoPoolsByItem,
      ammoChoiceId: undefined,
    } as Pick<Participant, 'ammoPoolsByItem' | 'ammoChoiceId'>;
    const choices = buildAmmoChoices(pseudo, items, weapon.ammoType);
    const chosen = choices[0];
    if (chosen) {
      const total = chosen.rounds;
      const weaponCharges = Math.min(capacity, total);
      return {
        condition,
        weaponCharges,
        ammoReserve: total - weaponCharges,
        ammoTotal: total,
        ammoBonus: chosen.damageBonus,
        ammoPenBonus: chosen.penBonus,
        ammoChoiceId: chosen.itemId,
        ammoChoices: choices,
      };
    }
    return {
      condition,
      weaponCharges: 0,
      ammoReserve: 0,
      ammoTotal: 0,
      ammoBonus: 0,
      ammoPenBonus: 0,
      ammoChoiceId: undefined,
      ammoChoices: choices,
    };
  }
  const bonuses = bestAmmoBonuses(inventory, items, weapon.ammoType);
  const weaponCharges = Math.min(capacity, ammoTotal);
  return {
    condition,
    weaponCharges,
    ammoReserve: ammoTotal - weaponCharges,
    ammoTotal,
    ammoBonus: bonuses.damageBonus,
    ammoPenBonus: bonuses.penBonus,
    ammoChoiceId: undefined,
    ammoChoices: [],
  };
}

// v0.2-A2: facing follows the move direction; it never affects LOS or cost.
function facingToward(from: HexCoord, to: HexCoord): number | null {
  const index = hexNeighbors(from).findIndex((n) => hexEquals(n, to));
  return index >= 0 ? index : null;
}

/** Sum of `payload.hitBonus` of all active aim effects. */
export function aimBonusFor(effects: Effect[]): number {
  return effects
    .filter((e) => e.id === 'aim')
    .reduce((sum, e) => {
      const bonus = e.payload?.hitBonus;
      return sum + (typeof bonus === 'number' ? bonus : 0);
    }, 0);
}

// v0.2-A1: a broken arm shortens effective range, a broken leg increases the
// AP cost of every movement step.
function effectiveWeaponRange(participant: Participant, baseRange: number): number {
  const mult = effectMinMultiplier(participant.effects, 'rangeMultiplier');
  return Math.max(1, Math.floor(baseRange * mult));
}

function movementCost(participant: Participant, baseCost: number): number {
  const mult = effectMultiplier(participant.effects, 'moveCostMultiplier');
  return Math.max(1, Math.ceil(baseCost * mult));
}

function meleeDamage(participant: Participant, weaponRange: number, damage: number): number {
  if (weaponRange !== 1) return damage;
  const mult = effectMinMultiplier(participant.effects, 'meleeDamageMultiplier');
  return Math.max(1, Math.round(damage * mult));
}

/**
 * Hit chance for a shot including active aim buffs (clamped 0..100).
 * Exported so tests verify the +15% aim bonus without rolling RNG.
 */
export function shootChance(params: {
  player: Participant;
  target: Participant;
  weapon: WeaponItem;
  zone: Zone;
  distanceHexes: number;
  config: BattleConfig;
  // Stage 9: accuracy bonus from the player's weapon skill (0..10).
  weaponSkillBonus?: number;
  // v0.2-A3: hit angle; a back hit disables the target's dodge.
  angle?: ArmorAngle;
  // v0.2-B1a: perk modifiers for the attacker and the target.
  attackerBonuses?: { hitBonusFlat?: number };
  targetBonuses?: { dodgeBonusFlat?: number };
  // v0.2-B2a: profession accuracy bonus (player only).
  professionBonuses?: { hitBonusFlat?: number };
  // v0.5-fix: target stands in a smoke area (not an effect on the participant).
  smokeCover?: boolean;
}): number {
  const { player, target, weapon, zone, distanceHexes, config } = params;
  const base = hitChance({
    perAttacker: player.stats.per,
    agiTarget: target.stats.agi,
    zone,
    distanceHexes,
    weapon: {
      range: effectiveWeaponRange(player, weapon.range),
      spread: weapon.spread,
      sniper: weapon.sniper,
    },
    positionAttacker: player.position,
    positionTarget: target.position,
    coverTarget:
      target.position === 'cover' ||
      params.smokeCover === true ||
      target.effects.some((e) => e.kind === 'smoke'),
    config: config.hit,
    perConfig: config.per,
    sniperConfig: config.distance.sniper,
    weaponSkillBonus: params.weaponSkillBonus,
    attackerHitPenalty: effectNumber(player.effects, 'hitPenalty'),
    targetDodgePenalty: effectNumber(target.effects, 'dodgePenalty'),
    angle: params.angle,
    attackerBonuses: params.attackerBonuses,
    targetBonuses: params.targetBonuses,
    professionBonuses: params.professionBonuses,
  });
  // Aiming raises a low chance but must not bypass the design accuracy
  // ceiling (`hit.clampMax`), which already caps the base formula at 95.
  return Math.min(
    config.hit.clampMax,
    Math.max(config.hit.clampMin, base.chance + aimBonusFor(player.effects)),
  );
}

// Cover needs an adjacent obstacle (wall/rock/tree/crate).
function hasAdjacentCover(state: BattleState, hex: HexCoord): boolean {
  return state.map.obstacles.some(
    (o) => (o.blocksLos || o.blocksMove) && hexDistance(o.hex, hex) === 1,
  );
}

/**
 * v0.37-fix: flat armor of the participant being hit. Player participants
 * carry their own perk + profession armor; the legacy fallback keeps hand-built
 * states (and fixtures without the field) working with the host's bonuses.
 */
function targetArmorFlat(target: Participant, fallback = 0): number {
  if (target.kind !== 'player') return 0;
  return (target.armorBonusFlat ?? fallback) + (target.setArmorFlat ?? 0);
}

/**

 * v0.40: effective armor for a hit zone. The player participant carries the
 * summed value of every worn layer (`equipment.armorValue`), so a coat over a
 * vest protects with both; mobs and legacy states fall back to the single best
 * piece stored in `equipment.armor`.
 */
function zoneArmorValue(
  target: Participant,
  zone: 'head' | 'torso' | 'arms' | 'legs',
  items: Item[],
  config: BattleConfig,
): number {
  const summed = target.equipment.armorValue?.[zone];
  if (summed !== undefined) return summed;
  const armorId = target.equipment.armor[zone];
  const armorItem = armorId ? items.find((i) => i.id === armorId) : undefined;
  return armorItem && armorItem.type === 'armor'
    ? armorConditionValue(
        armorItem,
        zone,
        target.armorCondition?.[zone],
        config.itemCondition,
        target.kind === 'player' ? target.armorQuality?.[zone] : undefined,
      )
    : 0;
}

/** v0.99: energy resistance per zone, separate from physical DR. */
function zoneEnergyArmorValue(
  target: Participant,
  zone: 'head' | 'torso' | 'arms' | 'legs',
  items: Item[],
  config: BattleConfig,
): number {
  const summed = target.equipment.energyArmorValue?.[zone];
  const flat = target.energyResistFlat ?? 0;
  if (summed !== undefined) return summed + flat;
  const armorId = target.equipment.armor[zone];
  const armorItem = armorId ? items.find((item) => item.id === armorId) : undefined;
  const gear = armorItem && armorItem.type === 'armor'
    ? armorConditionValue(
        armorItem,
        zone,
        target.armorCondition?.[zone],
        config.itemCondition,
        target.kind === 'player' ? target.armorQuality?.[zone] : undefined,
        'energy',
      )
    : 0;
  return gear + flat;
}

function radiationAbsorbPercent(target: Participant): number {
  return Math.max(0, Math.min(100, Math.round(target.radiationResist ?? 0)));
}

function laserArmorPierce(config: BattleConfig, weapon: { tags?: string[] }): number {
  const family = energyFamilyOf(weapon);
  return config.energyFamilies?.[family]?.armorPierce ?? 0;
}

/**
 * v0.99: applies a roll through the right defense for each damage component.
 * Physical-only shots keep the exact old formula and RNG order. Mixed shots
 * roll penetration once, radiation ignores penetration/angle armor entirely,
 * and the minimum damage floor applies once to the total, not per component.
 */
function resolveTypedDamage(params: {
  baseDamage: number;
  components: DamageComponent[];
  target: Participant;
  zone: 'head' | 'torso' | 'arms' | 'legs';
  angle: ArmorAngle;
  items: Item[];
  config: BattleConfig;
  rng: () => number;
  weaponLevel: number;
  pen: number;
  armorBonusFlat: number;
  armorSkillBonus: number;
  energyArmorPierce?: number;
}): number {
  if (params.baseDamage <= 0) return 0;
  const singlePhysical =
    params.components.length === 1 && params.components[0].type === 'physical';
  if (singlePhysical) {
    const armorValue = zoneArmorValue(
      params.target,
      params.zone,
      params.items,
      params.config,
    );
    const absorb = armorAbsorb({
      armorValue,
      weaponLevel: params.weaponLevel,
      angle: params.angle,
      config: params.config.armor,
      armorBonusFlat: params.armorBonusFlat,
      armorSkillBonus: params.armorSkillBonus,
    });
    const penetrated = rollPenetration({ pen: params.pen, rng: params.rng });
    return damageWithPenetration({
      baseDamage: params.baseDamage,
      absorb,
      penetrated,
      config: params.config.penetration,
      damageConfig: params.config.damage,
    });
  }
  const usesArmor = params.components.some(
    (component) => component.type === 'physical' || component.type === 'energy',
  );
  const penetrated = usesArmor
    ? rollPenetration({ pen: params.pen, rng: params.rng })
    : false;
  const zeroMinDamage = { ...params.config.damage, minDamage: 0 };
  let total = 0;
  let remaining = params.baseDamage;
  for (let index = 0; index < params.components.length; index += 1) {
    const component = params.components[index];
    const raw = index === params.components.length - 1
      ? remaining
      : Math.round(params.baseDamage * component.share);
    remaining -= raw;
    if (raw <= 0) continue;
    if (component.type === 'radiation') {
      // v1.70: lead plates on the vest protect their chosen hit zone.
      const zoneResist = params.target.radiationResistByZone?.[params.zone];
      const absorb = zoneResist !== undefined
        ? Math.max(0, Math.min(100, Math.round(zoneResist)))
        : radiationAbsorbPercent(params.target);
      total += Math.max(0, raw * (1 - absorb / 100));
      continue;
    }
    const armorValue = component.type === 'energy'
      ? zoneEnergyArmorValue(params.target, params.zone, params.items, params.config) *
        (1 - (params.energyArmorPierce ?? 0))
      : zoneArmorValue(params.target, params.zone, params.items, params.config);
    const absorb = armorAbsorb({
      armorValue,
      weaponLevel: params.weaponLevel,
      angle: params.angle,
      config: params.config.armor,
      armorBonusFlat: params.armorBonusFlat,
      armorSkillBonus: params.armorSkillBonus,
    });
    total += damageWithPenetration({
      baseDamage: raw,
      absorb,
      penetrated,
      config: params.config.penetration,
      damageConfig: zeroMinDamage,
    });
  }
  return Math.max(params.config.damage.minDamage, Math.round(total));
}

/**
 * v0.38: `armorAbsorb` expects the character level of the weapon's wielder, not
 * the equipment tier. Since the 8-tier rework `item.level` is 1-8 while the TZ
 * curve in `formulaAbove6` is calibrated for levels 1-22; passing the tier made
 * every tier-6+ weapon hit the 65% mitigation cap against high-level variant armor.
 */
function weaponArmorLevel(item: {
  level: number;
  requirements?: { level?: number };
}): number {
  return Math.max(1, item.requirements?.level ?? item.level);
}

/** Human-readable token name for the battle log. */
function participantLabel(participant: Participant, lang: Lang): string {
  if (participant.kind === 'player') return participant.characterName ?? 'player';
  return t(participant.mobNameKey ?? '', lang);
}

type SpecialEffectSpec = {
  kind: InfluenceKind | 'smoke' | 'flash' | 'panic';
  durationRounds: number;
  radius?: number;
  damagePerRound?: number;
  stunRounds?: number;
  hitPenalty?: number;
  apPenalty?: number;
};

function applySpecialEffect(
  target: Participant,
  effect: SpecialEffectSpec,
  sourceId: string,
  config: BattleConfig,
): void {
  let payload: Record<string, number> = {};
  if (effect.kind === 'burn' || effect.kind === 'poison' || effect.kind === 'bleed') {
    payload = defaultInfluencePayload(
      effect.kind,
      effect.damagePerRound ?? (effect.kind === 'burn'
        ? config.specialWeapons.burnDamagePerRound
        : undefined),
    );
  } else if (effect.kind === 'flash' || effect.kind === 'blind') {
    payload = {
      ...defaultInfluencePayload('blind'),
      hitPenalty: config.specialWeapons.flashHitPenalty,
    };
    if ((effect.stunRounds ?? 0) > 0) payload.stunRounds = effect.stunRounds ?? 1;
  } else if (effect.kind === 'stun') {
    payload = { stunRounds: effect.stunRounds ?? 1 };
  } else if (effect.kind === 'panic') {
    payload = { panicRounds: 1 };
  }
  if (effect.apPenalty) payload.apPenalty = effect.apPenalty;
  // Re-using the same grenade refreshes the effect instead of stacking it.
  target.effects = target.effects.filter((entry) => entry.id !== sourceId);
  target.effects.push({
    id: sourceId,
    kind: effect.kind,
    ttlRounds: effect.durationRounds,
    payload,
  });
}

/** True when the hex is inside a smoke/burn area of the given kind. */
function inArea(
  state: BattleState,
  hex: HexCoord,
  kind: AreaEffect['kind'],
): boolean {
  return (state.areas ?? []).some(
    (area) =>
      area.kind === kind &&
      area.ttlRounds > 0 &&
      hexDistance(area.center, hex) <= area.radius,
  );
}

/** Damage of the strongest fire area covering the hex (areas never stack). */
function burnDamageAt(state: BattleState, hex: HexCoord): number {
  let damage = 0;
  for (const area of state.areas ?? []) {
    if (area.kind !== 'burn' || area.ttlRounds <= 0) continue;
    if (hexDistance(area.center, hex) > area.radius) continue;
    damage = Math.max(damage, area.damagePerRound ?? 0);
  }
  return damage;
}

/** Adds or refreshes a smoke/fire area. The same grenade refreshes its TTL. */
function applyAreaEffect(
  state: BattleState,
  effect: SpecialEffectSpec,
  center: HexCoord,
  sourceId: string,
  config: BattleConfig,
): void {
  if (effect.kind !== 'smoke' && effect.kind !== 'burn') return;
  const area: AreaEffect = {
    id: sourceId,
    kind: effect.kind,
    center: { ...center },
    radius: effect.radius ?? 0,
    ttlRounds: effect.durationRounds,
    damagePerRound:
      effect.kind === 'burn'
        ? effect.damagePerRound ?? config.specialWeapons.burnDamagePerRound
        : undefined,
  };
  state.areas = (state.areas ?? []).filter((entry) => entry.id !== sourceId);
  state.areas.push(area);
}

/**
 * Applies one explosion hit to a participant. The caller has already checked
 * the radius; this helper handles LOS, armor, penetration and armour wear.
 * Returns the final damage for logging/tests.
 */
function applyExplosionDamage(params: {
  state: BattleState;
  target: Participant;
  center: HexCoord;
  baseDamage: number;
  damageMult: number;
  item: { level: number; pen: number };
  items: Item[];
  config: BattleConfig;
  rng: () => number;
  lang: Lang;
  push: (
    type: BattleLogType,
    text: string,
    actor?: string,
    meta?: Record<string, unknown>,
  ) => void;
  playerBonuses?: PerkBonuses;
  professionBonuses?: Partial<ProfessionBonuses>;
  armorSkillBonus?: number;
  ignoreLos?: boolean;
  // v0.37-fix: rocket blasts inherit the shooter's damage perks/skill exactly
  // like the direct hit. Grenades and flares leave this at 1.
  attackerDamageMult?: number;
  monsterDamageMult?: number;
  // A flare reuses the blast damage math but must not claim it was a grenade.
  logHitKey?: string;
  logDeathKey?: string;
}): number {
  const { target, center, baseDamage, damageMult } = params;
  if (target.hp <= 0 || baseDamage <= 0) return 0;
  const distance = hexDistance(center, target.hex);
  if (distance > 1) return 0;
  if (
    !params.ignoreLos &&
    distance > 0 &&
    !hasLineOfSight({
      from: center,
      to: target.hex,
      obstacles: params.state.map.obstacles,
      mapWidth: params.state.map.width,
      mapHeight: params.state.map.height,
    })
  ) {
    return 0;
  }

  const damage = Math.floor(
    baseDamage *
      damageMult *
      (params.attackerDamageMult ?? 1) *
      (target.kind === 'mob' ? (params.monsterDamageMult ?? 1) : 1),
  );
  if (damage <= 0) return 0;

  const angle = getArmorAngle({
    attackerHex: center,
    targetHex: target.hex,
    targetFacing: target.facing,
  });
  const armorValue = zoneArmorValue(target, 'torso', params.items, params.config);
  const absorb = armorAbsorb({
    armorValue,
    weaponLevel: params.item.level,
    angle,
    config: params.config.armor,
    armorBonusFlat: targetArmorFlat(
      target,
      (params.playerBonuses?.armorBonusFlat ?? 0) +
        (params.professionBonuses?.armorBonusFlat ?? 0),
    ),
    armorSkillBonus: target.kind === 'player' ? (params.armorSkillBonus ?? 0) : 0,
  });
  const penetrated = rollPenetration({ pen: params.item.pen, rng: params.rng });
  let finalDamage = damageWithPenetration({
    baseDamage: damage,
    absorb,
    penetrated,
    config: params.config.penetration,
    damageConfig: params.config.damage,
  });
  // v0.51: psionic/profession damage reduction protects against every damage
  // source, not only mob shots. Player shots and explosions use this helper.
  const reduction = clamp(effectNumber(target.effects, 'damageReduction') / 100, 0, 0.9);
  finalDamage = Math.max(0, Math.round(finalDamage * (1 - reduction)));
  const zoneResult = applyZoneDamage(target, 'torso', finalDamage, {
    breakChance: 0,
    rng: params.rng,
  });
  Object.assign(target, zoneResult.newParticipant);
  if (armorValue > 0 && target.armorCondition?.torso) {
    target.armorHits = {
      head: target.armorHits?.head ?? 0,
      torso: (target.armorHits?.torso ?? 0) + 1,
      arms: target.armorHits?.arms ?? 0,
      legs: target.armorHits?.legs ?? 0,
    };
  }

  const label = participantLabel(target, params.lang);
  params.push(
    'hit',
    t(params.logHitKey ?? 'battle.log.explosion_hit', params.lang, {
      target: label,
      dmg: finalDamage,
    }),
    PLAYER_ID,
    { targetId: target.id, center: { ...center }, damage: finalDamage },
  );
  if (target.hp === 0) {
    params.push(
      'death',
      t(params.logDeathKey ?? 'battle.log.explosion_death', params.lang, { target: label }),
      PLAYER_ID,
      { targetId: target.id, center: { ...center } },
    );
  }
  return finalDamage;
}

/**
 * v0.37-fix: a rocket's blast is the same weapon damage roll as the direct
 * hit, so it must carry the shooter's flat perk damage and damage multipliers
 * (perk, profession, firearm, weapon skill, monster bonus). Grenades and
 * flares keep using their own base damage.
 */
function rocketBlastProfile(params: {
  player: Participant;
  weapon: { damage: { min: number; max: number }; weaponCategory: string; tags?: string[] };
  playerBonuses?: PerkBonuses;
  professionBonuses?: Partial<ProfessionBonuses>;
  weaponSkillDamageMult?: number;
  rng: () => number;
}): { baseDamage: number; attackerDamageMult: number; monsterDamageMult: number } {
  const { player, weapon } = params;
  let baseDamage = rollDamage({
    weaponDamage: weapon.damage,
    ammoBonus: player.ammoBonus ?? 0,
    rng: params.rng,
  });
  const perkMin = params.playerBonuses?.weaponDamageMin?.[weapon.weaponCategory] ?? 0;
  const perkMax = params.playerBonuses?.weaponDamageMax?.[weapon.weaponCategory] ?? 0;
  if (perkMax > 0) baseDamage += randomBetween(perkMin, perkMax, params.rng);
  const firearmMult =
    weapon.weaponCategory === 'melee'
      ? 1
      : (params.playerBonuses?.firearmDamageMult ?? 1);
  // v1.99.5: Demolitionist applies to rockets (direct hit inherits the same
  // blast profile, so one multiplier covers both).
  const explosiveMult = weapon.tags?.includes('launcher')
    ? (params.playerBonuses?.explosiveDamageMult ?? 1)
    : 1;
  return {
    baseDamage,
    attackerDamageMult:
      (params.playerBonuses?.damageMult ?? 1) *
      (params.professionBonuses?.damageMult ?? 1) *
      firearmMult *
      explosiveMult *
      (params.weaponSkillDamageMult ?? 1),
    monsterDamageMult: params.playerBonuses?.monsterDamageMult ?? 1,
  };
}

/**
 * v0.37: rockets are area weapons. The direct hit uses the normal shot path;
 * this helper damages everyone else within `specialWeapons.rocketBlast.radius`
 * (one hex by default). `includeCenter` is true for a ground shot, where the
 * impact hex itself is the epicentre and nobody took direct damage yet.
 */
function applyRocketBlast(params: {
  state: BattleState;
  center: HexCoord;
  baseDamage: number;
  item: { level: number; pen: number };
  items: Item[];
  config: BattleConfig;
  rng: () => number;
  lang: Lang;
  push: (
    type: BattleLogType,
    text: string,
    actor?: string,
    meta?: Record<string, unknown>,
  ) => void;
  playerBonuses?: PerkBonuses;
  professionBonuses?: Partial<ProfessionBonuses>;
  armorSkillBonus?: number;
  skipId?: string;
  includeCenter: boolean;
  // v0.37-fix: blast damage uses the same shooter multipliers as the shot.
  attackerDamageMult?: number;
  monsterDamageMult?: number;
}): void {
  const blast = params.config.specialWeapons.rocketBlast;
  for (const target of params.state.participants) {
    if (target.hp <= 0 || target.id === params.skipId) continue;
    const distance = hexDistance(params.center, target.hex);
    if (distance > blast.radius) continue;
    if (distance === 0 && !params.includeCenter) continue;
    applyExplosionDamage({
      state: params.state,
      target,
      center: params.center,
      baseDamage: params.baseDamage,
      damageMult: distance === 0 ? 1 : blast.neighborDamageMult,
      item: params.item,
      items: params.items,
      config: params.config,
      rng: params.rng,
      lang: params.lang,
      push: params.push,
      playerBonuses: params.playerBonuses,
      professionBonuses: params.professionBonuses,
      armorSkillBonus: params.armorSkillBonus,
      attackerDamageMult: params.attackerDamageMult,
      monsterDamageMult: params.monsterDamageMult,
    });
  }
}

function randomScatterHex(
  state: BattleState,
  target: HexCoord,
  rng: () => number,
): HexCoord {
  const neighbors = hexNeighbors(target).filter(
    (hex) =>
      hex.q >= 0 &&
      hex.r >= 0 &&
      hex.q < state.map.width &&
      hex.r < state.map.height,
  );
  if (neighbors.length === 0) return target;
  return neighbors[Math.floor(rng() * neighbors.length)];
}

// Stage 5e: endTurn only hands control to the mobs; the round bookkeeping
// (AP, heal limit, effect ticks) moved to runEnemyTurn.
function playerOrder(state: BattleState): Participant[] {
  return state.turnOrder
    .map((id) => state.participants.find((p) => p.id === id))
    .filter((p): p is Participant => Boolean(p && p.kind === 'player'));
}

function nextLivingPlayer(state: BattleState, afterId: string): string | null {
  const order = playerOrder(state);
  const start = order.findIndex((p) => p.id === afterId);
  for (let step = 1; step <= order.length; step += 1) {
    const player = order[(start + step) % order.length];
    if (player.hp > 0 && !player.turnDone) return player.id;
  }
  return null;
}

function firstLivingPlayer(state: BattleState): string | null {
  return playerOrder(state).find((p) => p.hp > 0)?.id ?? null;
}

function checkBattleEnd(
  state: BattleState,
  push: (type: BattleLogType, text: string, actor?: string) => void,
  lang: Lang,
): void {
  if (state.status !== 'active') return;
  const living = state.participants.filter((p) => p.hp > 0);
  // v0.21: a friendly NPC does not keep a solo battle alive after the real
  // player dies; only player-controlled participants count for defeat.
  const playerAlive = living.some(
    (p) => p.kind === 'player' && sideOf(p) === 'player',
  );
  const enemyAlive = living.some((p) => sideOf(p) === 'enemy');
  if (!playerAlive) {
    state.status = 'defeat';
    state.result = 'defeat';
    state.phase = 'finished';
    push('system', t('battle.log.defeat', lang), 'system');
    return;
  }
  // v1.41: operations never end while any enemy is still alive. Assassinate
  // missions still track their target in context/UI, but like eliminate/survive
  // they require clearing every wave; only then does the engine declare victory.
  if (!enemyAlive) {
    const wave = state.context.missionWave ?? 0;
    const total = state.context.missionWaveTotal ?? 1;
    if (wave + 1 < total) {
      // v0.54: the mission room has another wave. The service spawns it and
      // extends the battlefield; victory is only possible after the last wave.
      push('system', t('battle.log.mission_wave_cleared', lang, {
        wave: wave + 1,
        total,
      }), 'system');
      return;
    }
    state.status = 'victory';
    state.result = 'victory';
    state.phase = 'finished';
    push('system', t('battle.log.victory', lang), 'system');
  }
}

// v1.89: escape mechanic. The leftmost column of the battlefield is the
// escape zone; a player-controlled participant who ends ESCAPE_ROUNDS turns
// there leaves the fight as 'fled'.
export const ESCAPE_ROUNDS = 2;

function isPlayerControlled(p: Participant): boolean {
  return p.kind === 'player';
}

export function inEscapeZone(hex: HexCoord): boolean {
  return hex.q === 0;
}

export function applyAction(params: {
  state: BattleState;
  action: Action;
  config: BattleConfig;
  items: Item[];
  mobs: Mob[];
  // v0.5-fix: active abilities available to this character.
  abilities?: Ability[];
  // v0.5-fix: switching weapons needs the character's real inventory rows.
  inventory?: InventoryRow[];
  rng: () => number;
  lang: Lang;
  // Stage 9: accuracy bonus from the player's weapon skill (0..10).
  weaponSkillBonus?: number;
  // v0.5-fix: damage multiplier from the same skill (1.0..1 + maxDamageBonus).
  weaponSkillDamageMult?: number;
  // v0.2-B1a: aggregated perk bonuses of the player (never of a mob).
  playerBonuses?: PerkBonuses;
  // v0.2-B2a: aggregated profession bonuses of the player (never of a mob).
  professionBonuses?: Partial<ProfessionBonuses>;
  // v0.2-B3: the player's armor skill also protects against explosions.
  armorSkillBonus?: number;
  // v0.6-LAN: which player participant is acting. Defaults to the legacy host.
  actorId?: string;
  // v1.49: acting character level for level-scaled item healing.
  playerLevel?: number;
}): ActionResult {
  const { state, action, config, items, rng, lang } = params;
  const actorId = params.actorId ?? PLAYER_ID;

  if (state.status !== 'active') return { ok: false, error: 'battle_finished' };
  if (state.phase === 'enemy_turn') return { ok: false, error: 'not_your_turn' };
  if (state.currentActorId !== actorId) return { ok: false, error: 'not_your_turn' };

  const next = structuredClone(state);
  const player = next.participants.find((p) => p.id === actorId);
  if (!player || player.kind !== 'player') return { ok: false, error: 'invalid_target' };

  const entries: BattleLogEntry[] = [];
  // Stage 9: set on a successful player shot, consumed by the service layer.
  let weaponCategoryHit: string | undefined;
  let crateLoot: { participantId: string; itemId: string; qty: number } | undefined;
  let forageLoot: { participantId: string; itemId: string; qty: number } | undefined;
  const push = (
    type: BattleLogType,
    text: string,
    actor = actorId,
    meta?: Record<string, unknown>,
  ): void => {
    const entry: BattleLogEntry = { round: next.round, actor, type, text, meta, createdAt: nowIso() };
    entries.push(entry);
    next.log.push(entry);
  };

  switch (action.type) {
    case 'move':
    case 'movePath': {
      // v1.99.7: movePath applies a whole walk in one action — the same
      // per-step rules as move (adjacency, obstacles, occupancy, stance
      // cost, escape-zone reset), AP charged per step. The walk stops when
      // the AP pool runs out; an unreachable step rejects the action.
      const steps = action.type === 'move' ? [action.to] : action.path;
      const startHex = player.hex;
      const occupiedHexes = () =>
        next.participants
          .filter((p) => p.id !== player.id && p.hp > 0)
          .map((p) => p.hex);
      const walked: HexCoord[] = [];
      for (const step of steps) {
        const check = canMoveTo({
          from: player.hex,
          to: step,
          obstacles: next.map.obstacles,
          occupiedHexes: occupiedHexes(),
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        });
        if (!check.ok) return { ok: false, error: check.reason };
        const baseCost =
          player.position === 'run'
            ? config.apCosts.moveRun
            : player.position === 'crouch'
              ? config.apCosts.moveCrouch
              : config.apCosts.moveStand;
        const cost = movementCost(player, baseCost);
        if (player.ap < cost) break;
        const facing = facingToward(player.hex, step);
        player.ap -= cost;
        player.hex = { ...step };
        if (facing !== null) player.facing = facing;
        // v1.89: stepping out of the escape zone resets the escape counter.
        if (isPlayerControlled(player) && !inEscapeZone(player.hex)) {
          player.escapeProgress = 0;
        }
        walked.push({ ...step });
      }
      if (walked.length === 0) {
        // Either the very first step was unaffordable or (single move) the
        // cost check broke out of the loop before moving.
        return { ok: false, error: 'not_enough_ap' };
      }
      if (walked.length > 1) {
        // v1.99.7: publish the route so clients replay the multi-hex walk
        // (the moveSeq guard consumes it once, like mob routes). The first
        // point is the start hex — the convention animateMobPath expects.
        player.movePath = [{ ...startHex }, ...walked];
        player.moveSeq = (player.moveSeq ?? 0) + 1;
      }
      const last = walked[walked.length - 1];
      push('info', t('battle.log.move', lang, { q: last.q, r: last.r }));
      break;
    }

    case 'throw': {
      const item = items.find((entry) => entry.id === action.itemId);
      if (!item || item.type !== 'throwable') return { ok: false, error: 'not_throwable' };
      const row = params.inventory?.find((entry) => entry.id === action.inventoryId);
      if (!row || row.itemId !== item.id || row.qty < 1) {
        return { ok: false, error: 'unknown_item' };
      }
      const to = action.to;
      if (
        to.q < 0 || to.r < 0 ||
        to.q >= next.map.width || to.r >= next.map.height
      ) {
        return { ok: false, error: 'out_of_bounds' };
      }
      const distance = hexDistance(player.hex, to);
      if (distance > item.range) return { ok: false, error: 'out_of_range' };
      if (player.ap < item.apCost) return { ok: false, error: 'not_enough_ap' };

      // v1.99.4: thrown items arc over ANY cover (sandbags, barricades, walls)
      // — the standing way to flush a camper out of a fortified spot.
      if (
        !hasThrowPath({
          from: player.hex,
          to,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        })
      ) {
        return { ok: false, error: 'no_line_of_sight' };
      }

      // v1.70 player-only deployable holographic barrier: choose an empty hex,
      // pay the throw AP and raise a temporary blocking obstacle there.
      if (item.barrier) {
        if (
          next.participants.some((entry) => entry.hp > 0 && hexEquals(entry.hex, to)) ||
          next.map.obstacles.some((entry) => hexEquals(entry.hex, to))
        ) {
          return { ok: false, error: 'occupied' };
        }
        player.ap -= item.apCost;
        next.map.obstacles.push({
          hex: { ...to },
          type: item.barrier.type,
          blocksLos: true,
          blocksMove: true,
          blocksMelee: true,
          blocksProjectile: true,
          image: '/assets/obstacles/holo_barrier.png',
          ttlRounds: item.barrier.ttlRounds,
        });
        push(
          'info',
          t('battle.log.barrier_deploy', lang, { item: t(item.nameKey, lang) }),
          actorId,
          {
            throw: true,
            barrier: true,
            itemId: item.id,
            from: { ...player.hex },
            to: { ...to },
            obstacleType: item.barrier.type,
          },
        );
        break;
      }

      player.ap -= item.apCost;
      const hit = rng() * 100 < config.specialWeapons.throwAccuracy;
      const center =
        !hit && rng() * 100 < config.specialWeapons.throwScatterChance
          ? randomScatterHex(next, to, rng)
          : to;
      push(
        'info',
        t(hit ? 'battle.log.throw' : 'battle.log.throw_scatter', lang, {
          item: t(item.nameKey, lang),
          q: center.q,
          r: center.r,
        }),
        actorId,
        {
          throw: true,
          from: { ...player.hex },
          to: { ...center },
          blast: { center: { ...center }, radius: 1, kind: 'grenade' },
        },
      );

      // v1.99.5: Demolitionist multiplies thrown explosive damage.
      const baseDamage =
        rollDamage({ weaponDamage: item.damage, ammoBonus: 0, rng }) *
        (params.playerBonuses?.explosiveDamageMult ?? 1);
      const blastVictims = new Set<string>();
      if (baseDamage > 0) {
        const blast = item.blast;
        for (const target of next.participants) {
          if (target.hp <= 0) continue;
          const targetDistance = hexDistance(center, target.hex);
          if (targetDistance > 1) continue;
          const dealt = applyExplosionDamage({
            state: next,
            target,
            center,
            baseDamage,
            damageMult: targetDistance === 0 ? 1 : blast.neighborDamageMult,
            item: { level: weaponArmorLevel(item), pen: item.pen },
            items,
            config,
            rng,
            lang,
            push,
            playerBonuses: params.playerBonuses,
            professionBonuses: params.professionBonuses,
            armorSkillBonus: params.armorSkillBonus,
          });
          if (dealt > 0) blastVictims.add(target.id);
        }

        // Shrapnel: up to two extra hits on random neighbours, 35% each.
        const neighbours = next.participants.filter(
          (target) => target.hp > 0 && hexDistance(center, target.hex) === 1,
        );
        for (let i = 0; i < blast.shrapnelMax; i += 1) {
          if (rng() >= blast.shrapnelChance || neighbours.length === 0) continue;
          const target = neighbours[Math.floor(rng() * neighbours.length)];
          const dealt = applyExplosionDamage({
            state: next,
            target,
            center,
            baseDamage,
            damageMult: blast.shrapnelDamageMult,
            item,
            items,
            config,
            rng,
            lang,
            push,
            playerBonuses: params.playerBonuses,
            professionBonuses: params.professionBonuses,
            armorSkillBonus: params.armorSkillBonus,
            ignoreLos: true,
          });
          if (dealt > 0) blastVictims.add(target.id);
        }
      }

      if (item.effect) {
        const spec: SpecialEffectSpec = {
          kind: item.effect.kind,
          durationRounds: item.effect.durationRounds,
          radius: item.effect.radius,
          damagePerRound: item.effect.damagePerRound,
        };
        // Smoke and fire belong to the battlefield, not to the bodies that
        // happened to stand in the blast. Anyone entering later is affected.
        if (item.effect.kind === 'smoke' || item.effect.kind === 'burn') {
          applyAreaEffect(next, spec, center, item.id, config);
          // A directly hit target keeps burning even after leaving the hex.
          if (item.effect.kind === 'burn') {
            for (const target of next.participants) {
              if (target.hp <= 0 || !blastVictims.has(target.id)) continue;
              applySpecialEffect(target, spec, item.id, config);
            }
          }
        } else {
          const radius = item.effect.radius ?? 0;
          for (const target of next.participants) {
            if (target.hp <= 0) continue;
            if (hexDistance(center, target.hex) > radius) continue;
            applySpecialEffect(target, spec, item.id, config);
          }
        }
      }
      break;
    }

    case 'fireFlare': {
      if (!player.equipment.weaponId) return { ok: false, error: 'no_weapon' };
      const baseWeapon = findWeapon(items, player.equipment.weaponId);
      if (!baseWeapon || baseWeapon.weaponCategory !== 'flare') {
        return { ok: false, error: 'no_flare' };
      }
      // v0.21: a flare launcher accepts the same per-instance upgrades as a
      // firearm. Use the effective range/damage, not the raw data definition.
      const weapon = effectiveWeapon(baseWeapon, player.weaponCondition, config.itemCondition);
      if (action.ammoId) {
        const ammo = items.find((entry) => entry.id === action.ammoId);
        if (
          !ammo ||
          ammo.type !== 'ammo' ||
          ammo.ammoType !== baseWeapon.ammoType
        ) {
          return { ok: false, error: 'unknown_item' };
        }
      }
      const target = action.targetId
        ? next.participants.find((entry) => entry.id === action.targetId && entry.hp > 0)
        : undefined;
      if (action.targetId && !target) return { ok: false, error: 'invalid_target' };
      const to = target?.hex ?? action.to;
      if (!to) return { ok: false, error: 'invalid_target' };
      if (
        to.q < 0 || to.r < 0 ||
        to.q >= next.map.width || to.r >= next.map.height
      ) {
        return { ok: false, error: 'out_of_bounds' };
      }
      const distance = hexDistance(player.hex, to);
      const flarePerkRange =
        params.playerBonuses?.weaponRange?.[baseWeapon.weaponCategory] ?? 0;
      if (distance > effectiveWeaponRange(player, weapon.range + flarePerkRange)) {
        return { ok: false, error: 'out_of_range' };
      }
      if (
        !hasLineOfSight({
          from: player.hex,
          to,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        })
      ) {
        return { ok: false, error: 'no_line_of_sight' };
      }
      const charges = player.weaponCharges ?? baseWeapon.charges ?? 0;
      if (charges <= 0) return { ok: false, error: 'no_ammo' };
      const cost = config.apCosts.shootFlare;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };

      player.ap -= cost;
      player.weaponCharges = charges - 1;
      player.energyShots = 0;
      if (player.weaponCondition) {
        player.weaponShots = (player.weaponShots ?? 0) + 1;
      }
      // A flare is a successful attack with the flare category: it wears the
      // launcher and trains the mapped light-weapon skill.
      weaponCategoryHit = baseWeapon.weaponCategory;
      consumeAmmoRounds(player, baseWeapon.ammoType, 1);
      // spec-12: the flare is a weak attack, not just a debuff. Only the
      // participants standing exactly on the target hex take the hit.
      let flareDamage = rollDamage({
        weaponDamage: weapon.damage,
        ammoBonus: 0,
        rng,
      });
      // v0.6 perk integration: flare guns are firearms, so category damage,
      // generic damage multipliers and the psi firearm penalty must apply here
      // too. Otherwise a psyker could bypass the weapon trade-off with a flare
      // launcher. Monster-only damage is applied per target below.
      const flarePerkMin =
        params.playerBonuses?.weaponDamageMin?.[baseWeapon.weaponCategory] ?? 0;
      const flarePerkMax =
        params.playerBonuses?.weaponDamageMax?.[baseWeapon.weaponCategory] ?? 0;
      if (flarePerkMax > 0) {
        flareDamage += randomBetween(flarePerkMin, flarePerkMax, rng);
      }
      flareDamage = Math.round(
        flareDamage *
          (params.playerBonuses?.damageMult ?? 1) *
          (params.professionBonuses?.damageMult ?? 1) *
          (params.playerBonuses?.firearmDamageMult ?? 1),
      );
      const skilledFlareDamage =
        params.weaponSkillDamageMult && params.weaponSkillDamageMult !== 1
          ? Math.round(flareDamage * params.weaponSkillDamageMult)
          : flareDamage;
      if (flareDamage > 0) {
        for (const target of next.participants) {
          if (target.hp <= 0) continue;
          if (target.hex.q !== to.q || target.hex.r !== to.r) continue;
          applyExplosionDamage({
            state: next,
            target,
            center: to,
            baseDamage: skilledFlareDamage,
            damageMult:
              target.kind === 'mob'
                ? (params.playerBonuses?.monsterDamageMult ?? 1)
                : 1,
            item: { level: weaponArmorLevel(weapon), pen: weapon.pen },
            items,
            config,
            rng,
            lang,
            push,
            playerBonuses: params.playerBonuses,
            professionBonuses: params.professionBonuses,
            armorSkillBonus: params.armorSkillBonus,
            logHitKey: 'battle.log.flare_hit',
            logDeathKey: 'battle.log.flare_death',
          });
        }
      }
      const effectKind = baseWeapon.flareEffect ?? 'flash';
      const radius = baseWeapon.flareRadius ?? 1;
      for (const target of next.participants) {
        if (target.hp <= 0) continue;
        if (hexDistance(to, target.hex) > radius) continue;
        applySpecialEffect(
          target,
          {
            kind: effectKind,
            durationRounds: baseWeapon.flareDuration ?? 1,
            // The flare flash blinds and stuns for one enemy turn. The
            // flashbang keeps its accuracy-only effect.
            stunRounds: effectKind === 'flash' ? 1 : undefined,
          },
          `flare_${baseWeapon.id}`,
          config,
        );
      }
      push(
        'info',
        t('battle.log.flare', lang, {
          weapon: t(baseWeapon.nameKey, lang),
          q: to.q,
          r: to.r,
        }),
        actorId,
        {
          shot: true,
          to: { ...to },
          flare: true,
          blast: { center: { ...to }, radius: 1, kind: 'flare' },
        },
      );
      break;
    }

    case 'shoot': {
      const baseWeapon = findWeapon(items, player.equipment.weaponId);
      if (!player.equipment.weaponId) return { ok: false, error: 'no_weapon' };
      if (!baseWeapon) return { ok: false, error: 'unknown_item' };
      // A flare gun is fired through `fireFlare`, never through the normal
      // bullet path; otherwise it silently becomes a weak pistol that skips
      // its smoke/flash payload.
      if (baseWeapon.weaponCategory === 'flare') {
        return { ok: false, error: 'flare_action_required' };
      }
      const weapon = effectiveWeapon(baseWeapon, player.weaponCondition, config.itemCondition);
      if (weapon.handsRequired === 2 && hasEffect(player.effects, 'arm_broken')) {
        return { ok: false, error: 'arm_broken_two_handed' };
      }
      const charges = player.weaponCharges ?? weapon.charges;
      if (weapon.charges !== undefined && (charges ?? 0) <= 0) {
        return { ok: false, error: 'no_ammo' };
      }
      // v1.98: weapon mastery perks discount the shoot cost of a category;
      // keep in sync with the state.apCosts discount in buildBattleState.
      const shootBase = config.apCosts[SHOOT_COST_KEY[weapon.weaponCategory]];
      const shootDiscount =
        params.playerBonuses?.weaponApDiscount?.[weapon.weaponCategory] ?? 0;
      const cost = Math.max(1, shootBase - shootDiscount);
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      const perkRange = params.playerBonuses?.weaponRange?.[weapon.weaponCategory] ?? 0;
      const zone = action.zone ?? 'torso';
      const groundTo = action.to && !action.targetId ? action.to : null;
      // v0.37: launchers explode in a one-hex radius. The tag is the contract;
      // the heavy category alone also contains machine guns.
      const rocket =
        weapon.tags?.includes('launcher') === true ||
        weapon.tags?.includes('rocket') === true;
      const rocketBlast = config.specialWeapons.rocketBlast;

      let target = action.targetId
        ? next.participants.find((p) => p.id === action.targetId)
        : undefined;
      // v0.17: a ground shot at an occupied hex resolves as a normal shot at
      // that participant; an empty hex only spends AP and one round.
      if (!target && groundTo) {
        target = next.participants.find(
          (p) => p.hp > 0 && hexEquals(p.hex, groundTo) && sideOf(p) !== sideOf(player),
        );
      }

      if (!target) {
        if (!groundTo) return { ok: false, error: 'invalid_target' };
        const distance = hexDistance(player.hex, groundTo);
        if (distance > effectiveWeaponRange(player, weapon.range + perkRange)) {
          return { ok: false, error: 'out_of_range' };
        }
        const los = rocket
          ? hasProjectilePath({
              from: player.hex,
              to: groundTo,
              obstacles: next.map.obstacles,
              mapWidth: next.map.width,
              mapHeight: next.map.height,
            })
          : hasLineOfSight({
              from: player.hex,
              to: groundTo,
              obstacles: next.map.obstacles,
              mapWidth: next.map.width,
              mapHeight: next.map.height,
            });
        if (!los) return { ok: false, error: 'no_line_of_sight' };
        if (
          weapon.charges !== undefined &&
          player.weaponCondition &&
          isCriticalCondition(player.weaponCondition, config.itemCondition) &&
          rng() < config.itemCondition.criticalJamChance
        ) {
          player.ap -= cost;
          push('info', t('battle.log.weapon_jam', lang, { weapon: t(weapon.nameKey, lang) }));
          break;
        }
        player.ap -= cost;
        player.effects = player.effects.filter((e) => e.id !== 'aim');
        if (weapon.charges !== undefined) {
          player.weaponCharges = Math.max(0, (charges ?? 1) - 1);
          if (weapon.weaponCategory === 'energy') {
            player.energyShots = (player.energyShots ?? 0) + 1;
          }
          consumeAmmoRounds(player, weapon.ammoType, 1);
        }
        const groundBlast = rocket
          ? rocketBlastProfile({
              player,
              weapon,
              playerBonuses: params.playerBonuses,
              professionBonuses: params.professionBonuses,
              weaponSkillDamageMult: params.weaponSkillDamageMult,
              rng,
            })
          : { baseDamage: 0, attackerDamageMult: 1, monsterDamageMult: 1 };
        push(
          'info',
          t('battle.log.shoot_ground', lang, {
            weapon: t(weapon.nameKey, lang),
            q: groundTo.q,
            r: groundTo.r,
          }),
          actorId,
          {
            to: { ...groundTo },
            shot: true,
            ...(rocket
              ? {
                  blast: {
                    center: { ...groundTo },
                    radius: rocketBlast.radius,
                    kind: 'rocket',
                  },
                }
              : {}),
          },
        );
        if (rocket) {
          applyRocketBlast({
            state: next,
            center: groundTo,
            baseDamage: groundBlast.baseDamage,
            item: { level: weaponArmorLevel(weapon), pen: weapon.pen },
            items,
            config,
            rng,
            attackerDamageMult: groundBlast.attackerDamageMult,
            monsterDamageMult: groundBlast.monsterDamageMult,
            lang,
            push,
            playerBonuses: params.playerBonuses,
            professionBonuses: params.professionBonuses,
            armorSkillBonus: params.armorSkillBonus,
            includeCenter: true,
          });
        }
        break;
      }

      if (target.hp <= 0 || sideOf(target) === sideOf(player)) {
        return { ok: false, error: 'invalid_target' };
      }
      const distance = hexDistance(player.hex, target.hex);
      // Melee weapons use a separate path rule: a barricade blocks the strike
      // even though it does not block line of sight for ranged attacks.
      if (weapon.range === 1) {
        const meleePath = hasMeleePath({
          from: player.hex,
          to: target.hex,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        });
        if (!meleePath) return { ok: false, error: 'melee_blocked' };
      }
      if (distance > effectiveWeaponRange(player, weapon.range + perkRange)) {
        return { ok: false, error: 'out_of_range' };
      }
      const los = rocket
        ? hasProjectilePath({
            from: player.hex,
            to: target.hex,
            obstacles: next.map.obstacles,
            mapWidth: next.map.width,
            mapHeight: next.map.height,
          })
        : hasLineOfSight({
            from: player.hex,
            to: target.hex,
            obstacles: next.map.obstacles,
            mapWidth: next.map.width,
            mapHeight: next.map.height,
          });
      if (!los) return { ok: false, error: 'no_line_of_sight' };

      // v0.5: a critically worn firearm can jam. The action and AP are spent,
      // but no round leaves the magazine.
      if (
        weapon.charges !== undefined &&
        player.weaponCondition &&
        isCriticalCondition(player.weaponCondition, config.itemCondition) &&
        rng() < config.itemCondition.criticalJamChance
      ) {
        player.ap -= cost;
        push('info', t('battle.log.weapon_jam', lang, { weapon: t(weapon.nameKey, lang) }));
        break;
      }

      // v0.2-A3: the same angle drives both armor absorption and dodge.
      const angle = getArmorAngle({
        attackerHex: player.hex,
        targetHex: target.hex,
        targetFacing: target.facing,
      });
      const shotWeapon = perkRange > 0 ? { ...weapon, range: weapon.range + perkRange } : weapon;
      const shotSkillBonus =
        (params.weaponSkillBonus ?? 0) +
        weaponAccuracyBonus(player.weaponCondition, config.itemCondition, weapon);
      const attackerHitBonusFlat =
        (params.playerBonuses?.hitBonusFlat ?? 0) +
        (params.playerBonuses?.weaponHit?.[weapon.weaponCategory] ?? 0);
      const baseChance = shootChance({
        player,
        target,
        // The adjusted range keeps the distance curve consistent with the
        // perk-extended out_of_range check above.
        weapon: shotWeapon,
        zone: zone,
        distanceHexes: distance,
        config,
        weaponSkillBonus: shotSkillBonus,
        angle,
        attackerBonuses: {
          hitBonusFlat: attackerHitBonusFlat,
        },
        // v0.21: a player target keeps its own set dodge. Previously only mobs
        // shooting the player passed target bonuses, so PvP ignored set dodge.
        targetBonuses: {
          dodgeBonusFlat: target.setDodgeFlat ?? 0,
        },
        professionBonuses: params.professionBonuses,
        smokeCover: inArea(next, target.hex, 'smoke'),
      });

      // v0.2-A4: burst fire. One AP cost covers the whole burst; charges are
      // spent per shot and the burst stops early once the target is dead.
      let burst = weapon.burst ?? 1;
      if (weapon.charges !== undefined) {
        burst = Math.min(burst, Math.max(charges ?? 0, 1));
      }

      const gaussWeapon = weapon.tags?.includes('gauss') === true;
      const gaussCharged = !gaussWeapon || hasEffect(player.effects, 'aim');
      const gaussDamageMult = gaussWeapon
        ? (gaussCharged ? 1 : (config.gauss?.unchargedDamageMult ?? 0.5))
        : 1;
      const isMachineGun = weapon.tags?.some((tag) => tag === 'mg' || tag === 'machine_gun') === true;

      player.ap -= cost;
      // Aim is consumed by the shot it applies to.
      player.effects = player.effects.filter((e) => e.id !== 'aim');

      const targetName = participantLabel(target, lang);
      const zoneName = t(`ui.battle.zone.${zone}`, lang);
      const weaponName = t(weapon.nameKey, lang);
      const pellets = Math.max(1, weapon.pellets ?? 1);
      if (burst > 1) {
        push('info', t('battle.log.burst_start', lang, { weapon: weaponName, burst }));
      }

      if (pellets > 1) {
        const shotgun = config.shotgun ?? {
          closeRangeHexes: 2,
          closeDamageMult: 1.25,
          farDamageMult: 0.6,
          splashPelletsDivisor: 4,
          maxAdjacentTargets: 2,
          adjacentHitPenalty: 10,
          limbBreakMult: 2,
        };
        const shotDistance = hexDistance(player.hex, target.hex);
        const rangeMult = shotDistance <= shotgun.closeRangeHexes
          ? shotgun.closeDamageMult
          : shotgun.farDamageMult;
        const weaponLevel = weaponArmorLevel(weapon);
        const pelPen = Math.min(100, weapon.pen + (player.ammoPenBonus ?? 0));
        const breakChance = LIMB_BREAK_CHANCE * (shotgun.limbBreakMult ?? 2);
        const components = weaponDamageComponents(weapon);
        const burstCfg = isMachineGun
          ? { ...config.burst, accuracyPenaltyPerShot: config.machineGun?.recoilPenaltyPerShot ?? 8 }
          : config.burst;
        let shotsFired = 0;
        let totalHits = 0;
        for (let shell = 0; shell < burst; shell += 1) {
          if (target.hp <= 0) break;
          const penalty = burstAccuracyPenalty(shell, burstCfg);
          const chance = penalty > 0
            ? clamp(baseChance - penalty, config.hit.clampMin, config.hit.clampMax)
            : baseChance;
          shotsFired += 1;
          if (player.weaponCondition) player.weaponShots = (player.weaponShots ?? 0) + 1;
          if (weapon.charges !== undefined) {
            player.weaponCharges = (player.weaponCharges ?? weapon.charges) - 1;
          }
          // Roll every pellet before touching crit state: a forced crit is
          // consumed only when at least one pellet actually hits.
          const pelletHits: boolean[] = [];
          for (let pellet = 0; pellet < pellets; pellet += 1) {
            pelletHits.push(rng() * 100 < chance);
          }
          if (!pelletHits.some(Boolean)) {
            push('miss', t('battle.log.shoot_miss', lang, { target: targetName }), actorId, {
              shot: true,
              targetId: target.id,
              ...(weapon.weaponCategory === 'melee' ? { melee: true } : {}),
            });
            continue;
          }
          let damage = rollDamage({
            weaponDamage: weapon.damage,
            ammoBonus: player.ammoBonus ?? 0,
            rng,
          });
          const perkMin = params.playerBonuses?.weaponDamageMin?.[weapon.weaponCategory] ?? 0;
          const perkMax = params.playerBonuses?.weaponDamageMax?.[weapon.weaponCategory] ?? 0;
          if (perkMax > 0) damage += randomBetween(perkMin, perkMax, rng);
          if (params.weaponSkillDamageMult && params.weaponSkillDamageMult !== 1) {
            damage = Math.round(damage * params.weaponSkillDamageMult);
          }
          const forcedCrit = effectNumber(player.effects, 'critReady') > 0;
          const crit = forcedCrit || rollCrit({
            intel: player.stats.intel,
            config: config.damage,
            rng,
            critChanceFlat: (params.playerBonuses?.critChanceFlat ?? 0) + (params.professionBonuses?.critChanceFlat ?? 0),
          });
          if (forcedCrit) {
            player.effects = player.effects.filter(
              (entry) => Number(entry.payload?.critReady ?? 0) <= 0,
            );
          }
          if (crit) damage = applyCrit(damage, config.damage);
          const firearmMult = params.playerBonuses?.firearmDamageMult ?? 1;
          damage = Math.round(
            damage *
              (params.playerBonuses?.damageMult ?? 1) *
              (params.professionBonuses?.damageMult ?? 1) *
              firearmMult *
              rangeMult,
          );
          if (target.kind === 'mob') {
            damage = Math.round(damage * (params.playerBonuses?.monsterDamageMult ?? 1));
          }
          // Split without forcing a floor of 1 per pellet: weak shells may
          // have zero-damage pellets instead of multiplying minimum damage.
          const perPellet = Math.floor(damage / pellets);
          const remainder = Math.max(0, damage - perPellet * pellets);
          let pelletHitsCount = 0;
          let shellDamage = 0;
          let shellInstantBreak = false;
          let shellZoneBroke = false;
          for (let pellet = 0; pellet < pellets; pellet += 1) {
            if (!pelletHits[pellet]) continue;
            if (target.hp <= 0) break;
            const rawDamage = perPellet + (pellet < remainder ? 1 : 0);
            if (rawDamage <= 0) continue;
            pelletHitsCount += 1;
            let finalDamage = resolveTypedDamage({
              baseDamage: rawDamage,
              components,
              target,
              zone,
              angle,
              items,
              config,
              rng,
              weaponLevel,
              pen: pelPen,
              armorBonusFlat: targetArmorFlat(target),
              armorSkillBonus: 0,
              energyArmorPierce: laserArmorPierce(config, weapon),
            });
            const reduction = clamp(effectNumber(target.effects, 'damageReduction') / 100, 0, 0.9);
            finalDamage = Math.max(0, Math.round(finalDamage * (1 - reduction)));
            const zoneResult = applyZoneDamage(target, zone, finalDamage, {
              breakChance,
              rng,
            });
            Object.assign(target, zoneResult.newParticipant);
            if (zoneResult.instantBreak) shellInstantBreak = true;
            if (zoneResult.zoneBroke) shellZoneBroke = true;
            shellDamage += finalDamage;
          }
          if (pelletHitsCount > 0) {
            totalHits += 1;
            weaponCategoryHit = weapon.weaponCategory;
            if (player.weaponCondition) player.weaponHits = (player.weaponHits ?? 0) + 1;
            push(
              crit ? 'crit' : 'hit',
              t(crit ? 'battle.log.shoot_crit' : 'battle.log.shoot_hit', lang, {
                target: targetName,
                dmg: shellDamage,
                zone: zoneName,
              }),
              actorId,
              {
                shot: true,
                targetId: target.id,
                damage: shellDamage,
                shotgun: true,
                pellets,
                pelletHits: pelletHitsCount,
              },
            );
            if (angle === 'back') {
              push(
                'info',
                t(
                  target.stats.agi > 0
                    ? 'battle.log.back_attack_no_dodge'
                    : 'battle.log.back_attack',
                  lang,
                  { target: targetName },
                ),
              );
            } else if (angle === 'side') {
              push('info', t('battle.log.side_attack', lang, { target: targetName }));
            }
            if (shellInstantBreak) {
              push(
                'info',
                t('battle.log.instant_break', lang, { target: targetName, zone: zoneName }),
              );
            } else if (shellZoneBroke) {
              push(
                'info',
                t('battle.log.zone_broke', lang, { target: targetName, zone: zoneName }),
              );
            }
            if (target.hp === 0) {
              push('death', t('battle.log.shoot_death', lang, { target: targetName }));
            }

            // Cone spill is tied to a shell that actually hit. Each splash
            // target uses its own range/LOS/angle/cover/dodge chance and
            // damage-reduction/perk math; a full miss never spills.
            const adjacentPellets = Math.max(
              1,
              Math.floor(pellets / (shotgun.splashPelletsDivisor ?? 4)),
            );
            const splashTargets = next.participants
              .filter((entry) =>
                entry.hp > 0
                && entry.id !== target.id
                && sideOf(entry) !== sideOf(player)
                && hexDistance(entry.hex, target.hex) <= 1)
              .slice(0, shotgun.maxAdjacentTargets ?? 2);
            for (const splashTarget of splashTargets) {
              const splashDistance = hexDistance(player.hex, splashTarget.hex);
              if (splashDistance > effectiveWeaponRange(player, weapon.range + perkRange)) {
                continue;
              }
              if (
                !hasLineOfSight({
                  from: player.hex,
                  to: splashTarget.hex,
                  obstacles: next.map.obstacles,
                  mapWidth: next.map.width,
                  mapHeight: next.map.height,
                })
              ) {
                continue;
              }
              const splashAngle = getArmorAngle({
                attackerHex: player.hex,
                targetHex: splashTarget.hex,
                targetFacing: splashTarget.facing,
              });
              const splashBaseChance = shootChance({
                player,
                target: splashTarget,
                weapon: shotWeapon,
                zone: 'torso',
                distanceHexes: splashDistance,
                config,
                weaponSkillBonus: shotSkillBonus,
                angle: splashAngle,
                attackerBonuses: { hitBonusFlat: attackerHitBonusFlat },
                targetBonuses: { dodgeBonusFlat: splashTarget.setDodgeFlat ?? 0 },
                professionBonuses: params.professionBonuses,
                smokeCover: inArea(next, splashTarget.hex, 'smoke'),
              });
              const splashChance = clamp(
                splashBaseChance - (shotgun.adjacentHitPenalty ?? 10),
                config.hit.clampMin,
                config.hit.clampMax,
              );
              let splashHits = 0;
              let splashDamage = 0;
              for (let spill = 0; spill < adjacentPellets; spill += 1) {
                if (splashTarget.hp <= 0) break;
                if (rng() * 100 >= splashChance) continue;
                const rawDamage = perPellet + (spill < remainder ? 1 : 0);
                if (rawDamage <= 0) continue;
                splashHits += 1;
                let finalDamage = resolveTypedDamage({
                  baseDamage: rawDamage,
                  components,
                  target: splashTarget,
                  zone: 'torso',
                  angle: splashAngle,
                  items,
                  config,
                  rng,
                  weaponLevel,
                  pen: pelPen,
                  armorBonusFlat: targetArmorFlat(splashTarget),
                  armorSkillBonus: 0,
                  energyArmorPierce: laserArmorPierce(config, weapon),
                });
                const reduction = clamp(
                  effectNumber(splashTarget.effects, 'damageReduction') / 100,
                  0,
                  0.9,
                );
                finalDamage = Math.max(0, Math.round(finalDamage * (1 - reduction)));
                const zoneResult = applyZoneDamage(splashTarget, 'torso', finalDamage, {
                  breakChance,
                  rng,
                });
                Object.assign(splashTarget, zoneResult.newParticipant);
                splashDamage += finalDamage;
              }
              if (splashHits > 0) {
                push(
                  'hit',
                  t('battle.log.shoot_hit', lang, {
                    target: participantLabel(splashTarget, lang),
                    dmg: splashDamage,
                    zone: t('ui.battle.zone.torso', lang),
                  }),
                  actorId,
                  {
                    shot: true,
                    targetId: splashTarget.id,
                    damage: splashDamage,
                    shotgun: true,
                    shotgunSplash: true,
                  },
                );
              }
            }
          } else {
            push('miss', t('battle.log.shoot_miss', lang, { target: targetName }), actorId, {
              shot: true,
              targetId: target.id,
              ...(weapon.weaponCategory === 'melee' ? { melee: true } : {}),
            });
          }
        }
        if (burst > 1) {
          push(
            'info',
            t('battle.log.burst_end', lang, { hits: totalHits, total: shotsFired }),
          );
        }
        consumeAmmoRounds(player, weapon.ammoType, shotsFired);
        break;
      }

      let shotsFired = 0;
      let hits = 0;
      for (let i = 0; i < burst; i++) {
        // The rest of the burst is not spent on a corpse.
        if (target.hp <= 0) break;

        const burstCfg = isMachineGun
          ? { ...config.burst, accuracyPenaltyPerShot: config.machineGun?.recoilPenaltyPerShot ?? 8 }
          : config.burst;
        const penalty = burstAccuracyPenalty(i, burstCfg);
        const chance =
          penalty > 0
            ? clamp(baseChance - penalty, config.hit.clampMin, config.hit.clampMax)
            : baseChance;

        shotsFired += 1;
        if (player.weaponCondition) {
          player.weaponShots = (player.weaponShots ?? 0) + 1;
        }
        if (weapon.charges !== undefined) {
          // A charge is spent even on a miss.
          player.weaponCharges = (player.weaponCharges ?? weapon.charges) - 1;
        }

        if (rng() * 100 >= chance) {
          push('miss', t('battle.log.shoot_miss', lang, { target: targetName }), actorId, {
            shot: true,
            targetId: target.id,
            ...(weapon.weaponCategory === 'melee' ? { melee: true } : {}),
          });
          continue;
        }

        hits += 1;
        if (player.weaponCondition) {
          player.weaponHits = (player.weaponHits ?? 0) + 1;
        }
        weaponCategoryHit = weapon.weaponCategory;
        let damage = rollDamage({
          weaponDamage: weapon.damage,
          ammoBonus: player.ammoBonus ?? 0,
          rng,
        });
        // v0.6: Billy Kid / Coupe de Grace / Rifleman flat perk damage.
        const perkDamageMin = params.playerBonuses?.weaponDamageMin?.[weapon.weaponCategory] ?? 0;
        const perkDamageMax = params.playerBonuses?.weaponDamageMax?.[weapon.weaponCategory] ?? 0;
        if (perkDamageMax > 0) {
          damage += randomBetween(perkDamageMin, perkDamageMax, rng);
        }
        // v0.6: Steel aura — a melee hit always rolls the weapon's maximum.
        if (params.playerBonuses?.meleeMaxDamage && weapon.weaponCategory === 'melee') {
          damage = Math.max(damage, weapon.damage.max + (player.ammoBonus ?? 0) + perkDamageMax);
        }
        // v0.5-fix: skill damage share, before crits and armor.
        if (params.weaponSkillDamageMult && params.weaponSkillDamageMult !== 1) {
          damage = Math.round(damage * params.weaponSkillDamageMult);
        }
        const forcedCrit = effectNumber(player.effects, 'critReady') > 0;
        const crit = forcedCrit || rollCrit({
          intel: player.stats.intel,
          config: config.damage,
          rng,
          critChanceFlat: (params.playerBonuses?.critChanceFlat ?? 0) + (params.professionBonuses?.critChanceFlat ?? 0),
        });
        if (forcedCrit) {
          player.effects = player.effects.filter(
            (entry) => Number(entry.payload?.critReady ?? 0) <= 0,
          );
        }
        if (crit) damage = applyCrit(damage, config.damage);
        damage = meleeDamage(player, weapon.range, damage);
        // v0.2-B1a: perk damage multiplier applies before armor/penetration.
        // v0.2-B2a: the profession damage multiplier stacks on top of it.
        const firearmMult =
          weapon.weaponCategory === 'melee'
            ? 1
            : (params.playerBonuses?.firearmDamageMult ?? 1);
        // v1.99.5: Demolitionist covers the rocket's direct hit; the blast
        // inherits its own copy via rocketBlastProfile.
        const explosiveMult = weapon.tags?.includes('launcher')
          ? (params.playerBonuses?.explosiveDamageMult ?? 1)
          : 1;
        damage = Math.round(
          damage *
            (params.playerBonuses?.damageMult ?? 1) *
            (params.professionBonuses?.damageMult ?? 1) *
            firearmMult *
            explosiveMult,
        );
        // v0.6: High agressive only boosts damage against mobs.
        if (target.kind === 'mob') {
          damage = Math.round(damage * (params.playerBonuses?.monsterDamageMult ?? 1));
        }
        // v0.99: Gauss uncharged shots deal half damage; aiming charges them.
        if (gaussDamageMult !== 1) {
          damage = Math.max(1, Math.round(damage * gaussDamageMult));
        }

        let finalDamage = resolveTypedDamage({
          baseDamage: damage,
          components: weaponDamageComponents(weapon),
          target,
          zone,
          angle,
          items,
          config,
          rng,
          weaponLevel: weaponArmorLevel(weapon),
          pen: Math.min(100, weapon.pen + (player.ammoPenBonus ?? 0)),
          armorBonusFlat: targetArmorFlat(target),
          armorSkillBonus: 0,
          energyArmorPierce: laserArmorPierce(config, weapon),
        });
        // v0.51: shields and entrenchment reduce incoming player fire too.
        // Before this, damageReduction was read only in the two mob branches.
        const reduction = clamp(effectNumber(target.effects, 'damageReduction') / 100, 0, 0.9);
        finalDamage = Math.max(0, Math.round(finalDamage * (1 - reduction)));
        // A broken zone does not stop the burst: the next shots hit the same zone.
        const zoneResult = applyZoneDamage(target, zone, finalDamage, {
          breakChance: LIMB_BREAK_CHANCE,
          rng,
        });
        Object.assign(target, zoneResult.newParticipant);
        if (weapon.weaponCategory === 'melee' && target.hp > 0) {
          applySpecialEffect(target, { kind: 'bleed', durationRounds: 2 }, 'weapon_bleed', config);
        }
        // v0.99: machine-gun bursts suppress the target's next shot.
        if (isMachineGun && config.machineGun && target.hp > 0) {
          target.effects = target.effects.filter((entry) => entry.id !== 'suppressed');
          target.effects.push({
            id: 'suppressed',
            kind: 'debuff',
            ttlRounds: config.machineGun.suppressionTtlRounds,
            payload: { hitPenalty: config.machineGun.suppressionHitPenalty },
          });
        }
        // v1.51: incendiary rounds set the target on fire on a hit.
        if (target.hp > 0 && player.ammoChoiceId) {
          const chosenAmmo = items.find((entry) => entry.id === player.ammoChoiceId);
          if (chosenAmmo && (chosenAmmo.tags ?? []).includes('incendiary')) {
            applySpecialEffect(
              target,
              { kind: 'burn', durationRounds: 2 },
              'ammo_incendiary',
              config,
            );
          }
        }

        push(
          crit ? 'crit' : 'hit',
          t(crit ? 'battle.log.shoot_crit' : 'battle.log.shoot_hit', lang, {
            target: targetName,
            dmg: finalDamage,
            zone: zoneName,
          }),
          actorId,
          {
            shot: true,
            targetId: target.id,
            damage: finalDamage,
            ...(weapon.weaponCategory === 'melee' ? { melee: true } : {}),
            ...(rocket
              ? {
                  blast: {
                    center: { ...target.hex },
                    radius: rocketBlast.radius,
                    kind: 'rocket',
                  },
                }
              : {}),
          },
        );
        if (angle === 'back') {
          // v0.2-A3: report the disabled dodge when the target actually had
          // something to dodge with; otherwise the ordinary back-attack line.
          push(
            'info',
            t(
              target.stats.agi > 0
                ? 'battle.log.back_attack_no_dodge'
                : 'battle.log.back_attack',
              lang,
              { target: targetName },
            ),
          );
        } else if (angle === 'side') {
          push('info', t('battle.log.side_attack', lang, { target: targetName }));
        }
        if (zoneResult.instantBreak) {
          push(
            'info',
            t('battle.log.instant_break', lang, { target: targetName, zone: zoneName }),
          );
        } else if (zoneResult.zoneBroke) {
          push(
            'info',
            t('battle.log.zone_broke', lang, { target: targetName, zone: zoneName }),
          );
        }
        if (target.hp === 0) {
          push('death', t('battle.log.shoot_death', lang, { target: targetName }));
        }
      }

      if (burst > 1) {
        push(
          'info',
          t('battle.log.burst_end', lang, { hits, total: shotsFired }),
        );
      }
      if (gaussWeapon && !gaussCharged && hits > 0) {
        push(
          'info',
          t('battle.log.gauss_uncharged', lang, { weapon: weaponName }),
          actorId,
          { gaussUncharged: true },
        );
      }
      // The direct target already took shot damage; the rocket warhead only
      // adds the surrounding one-hex blast. A miss leaves a ground impact and
      // no area damage (the client still draws the impact mark).
      if (rocket && hits > 0) {
        const rocketBlastDamage = rocketBlastProfile({
          player,
          weapon,
          playerBonuses: params.playerBonuses,
          professionBonuses: params.professionBonuses,
          weaponSkillDamageMult: params.weaponSkillDamageMult,
          rng,
        });
        applyRocketBlast({
          state: next,
          center: target.hex,
          baseDamage: rocketBlastDamage.baseDamage,
          item: { level: weaponArmorLevel(weapon), pen: weapon.pen },
          items,
          config,
          rng,
          lang,
          push,
          playerBonuses: params.playerBonuses,
          professionBonuses: params.professionBonuses,
          attackerDamageMult: rocketBlastDamage.attackerDamageMult,
          monsterDamageMult: rocketBlastDamage.monsterDamageMult,
          armorSkillBonus: params.armorSkillBonus,
          skipId: target.id,
          includeCenter: false,
        });
      }
      consumeAmmoRounds(player, weapon.ammoType, shotsFired);
      if (weapon.weaponCategory === 'energy' && shotsFired > 0) {
        const special = config.specialWeapons;
        const family = energyFamilyOf(weapon);
        const familyCfg = config.energyFamilies?.[family] ?? {
          overheatShots: special.energyOverheatShots,
          forcedReloadShots: special.energyForcedReloadShots,
          overheatPenalty: special.energyOverheatPenalty,
          armorPierce: 0,
        };
        const nextShots = (player.energyShots ?? 0) + shotsFired;
        player.energyShots = nextShots;
        if (
          nextShots >= familyCfg.overheatShots &&
          nextShots < familyCfg.forcedReloadShots
        ) {
          player.effects = player.effects.filter((entry) => entry.id !== 'energy_overheat');
          player.effects.push({
            id: 'energy_overheat',
            kind: 'debuff',
            // Lasts through the enemy phase into the next player turn, so
            // the penalty is not immediately erased at the end of this round.
            ttlRounds: 2,
            payload: { hitPenalty: familyCfg.overheatPenalty },
          });
          push('info', t('battle.log.energy_overheat', lang, {
            penalty: familyCfg.overheatPenalty,
          }));
        }
        if (nextShots >= familyCfg.forcedReloadShots) {
          const leftover = player.weaponCharges ?? 0;
          if (leftover > 0 && player.ammoReserve !== undefined && !player.ammoChoiceId) {
            // The fallback reserve does not include loaded rounds; return the
            // unspent magazine rounds so a forced reload does not destroy them.
            player.ammoReserve += leftover;
          }
          player.weaponCharges = 0;
          push('info', t('battle.log.energy_forced_reload', lang));
        }
      }
      break;
    }

    case 'setStance': {
      const stances = ['stand', 'crouch', 'run', 'cover'];
      if (!stances.includes(action.stance)) return { ok: false, error: 'invalid_stance' };
      if (action.stance === player.position) break; // no-op, no AP, no log
      if (action.stance === 'cover' && !hasAdjacentCover(next, player.hex)) {
        return { ok: false, error: 'cover_not_available' };
      }
      const cost =
        action.stance === 'run'
          ? config.apCosts.setStanceRunEnter
          : player.position === 'run'
            ? config.apCosts.setStanceRunExit
            : action.stance === 'cover'
              ? config.apCosts.setStanceCover
              : config.apCosts.setStanceStandCrouch;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      player.ap -= cost;
      player.position = action.stance;
      push(
        'info',
        t('battle.log.stance_change', lang, {
          stance: t(`ui.battle.position.${action.stance}`, lang),
        }),
      );
      break;
    }

    case 'useAbility': {
      const ability = params.abilities?.find((entry) => entry.id === action.abilityId);
      if (!ability) return { ok: false, error: 'unknown_ability' };
      // Profession abilities cost no psi, so a zero psi pool must not block them.
      if (ability.costPsi > 0 && (player.psiMax ?? 0) <= 0) {
        return { ok: false, error: 'ability_unavailable' };
      }
      const cooldown = player.abilityCooldowns?.[ability.id] ?? 0;
      if (cooldown > 0) return { ok: false, error: 'ability_cooldown' };
      if (player.ap < ability.costAp) return { ok: false, error: 'not_enough_ap' };
      if ((player.psi ?? 0) < ability.costPsi) return { ok: false, error: 'not_enough_psi' };

      const effectKind = ability.effect?.kind;
      const offensive = Boolean(ability.damage) ||
        effectKind === 'poison' ||
        effectKind === 'burn' ||
        effectKind === 'blind' ||
        effectKind === 'stun' ||
        effectKind === 'panic';

      let targets: Participant[] = [player];
      let center: HexCoord | null = null;

      if (ability.targeting === 'hex') {
        const to = action.to;
        if (!to) return { ok: false, error: 'invalid_ability_target' };
        if (
          to.q < 0 || to.r < 0 ||
          to.q >= next.map.width || to.r >= next.map.height
        ) {
          return { ok: false, error: 'out_of_bounds' };
        }
        if (hexDistance(player.hex, to) > ability.range) {
          return { ok: false, error: 'out_of_range' };
        }
        if (!hasLineOfSight({
          from: player.hex,
          to,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        })) {
          return { ok: false, error: 'no_line_of_sight' };
        }
        center = { ...to };
        targets = next.participants.filter(
          (entry) => entry.hp > 0 && hexDistance(entry.hex, to) <= ability.radius,
        );
        if (ability.terrain) {
          if (next.map.obstacles.some((entry) => hexEquals(entry.hex, to))) {
            return { ok: false, error: 'blocked' };
          }
          if (next.participants.some((entry) => entry.hp > 0 && hexEquals(entry.hex, to))) {
            return { ok: false, error: 'occupied' };
          }
        }
      } else if (ability.targeting === 'participant') {
        const targetId = action.targetId ?? actorId;
        const found = next.participants.find(
          (entry) => entry.id === targetId && entry.hp > 0,
        );
        if (!found) return { ok: false, error: 'invalid_ability_target' };
        if (offensive && sideOf(found) === sideOf(player)) {
          return { ok: false, error: 'invalid_ability_target' };
        }
        if (ability.heal && sideOf(found) !== sideOf(player)) {
          return { ok: false, error: 'invalid_ability_target' };
        }
        if (hexDistance(player.hex, found.hex) > ability.range) {
          return { ok: false, error: 'out_of_range' };
        }
        targets = [found];
      }

      player.ap -= ability.costAp;
      player.psi = (player.psi ?? 0) - ability.costPsi;
      player.abilityCooldowns = {
        ...(player.abilityCooldowns ?? {}),
        [ability.id]: ability.cooldownRounds,
      };
      const abilityName = t(ability.nameKey, lang);
      const effectSourceId = `ability_${ability.id}`;

      for (const target of targets) {
        if (ability.damage && target.hp > 0) {
          let damage = rollDamage({
            weaponDamage: ability.damage,
            ammoBonus: 0,
            rng,
          });
          // v0.6: Psi-attack multiplies outgoing psi damage.
          // TZ: Intuition is the main psi stat; +2% damage per point.
          const intuitionMult = 1 + Math.max(0, player.stats.int) * 0.02;
          const psiDamageMult = ability.source === 'psi'
            ? (params.playerBonuses?.psiDamageMult ?? 1)
            : 1;
          // v1.49: psi powers now grow with character level and intellect as
          // well as intuition, so 8-14 base damage does not stay flat at 22.
          const casterLevel = Math.max(1, player.level ?? 1);
          const levelPsiMult = 1 + 0.08 * (casterLevel - 1) + 0.01 * Math.max(0, player.stats.intel);
          damage = Math.round(
            damage *
              intuitionMult *
              levelPsiMult *
              psiDamageMult *
              (params.professionBonuses?.psiDamageMult ?? 1),
          );
          const zoneResult = applyZoneDamage(target, 'torso', damage);
          Object.assign(target, zoneResult.newParticipant);
          push(
            'hit',
            t('battle.log.ability_damage', lang, {
              ability: abilityName,
              target: participantLabel(target, lang),
              dmg: damage,
            }),
            actorId,
            { targetId: target.id, damage, abilityId: ability.id },
          );
        }

        if (ability.heal && target.hp > 0) {
          let desired = Math.round(
            ability.heal.min + rng() * Math.max(0, ability.heal.max - ability.heal.min),
          );
          const healMult = ability.source === 'psi'
            ? (params.playerBonuses?.psiHealMult ?? 1)
            : (params.professionBonuses?.healMult ?? 1);
          desired = Math.round(desired * healMult);
          const healed = Math.min(desired, Math.max(0, target.hpMax - target.hp));
          target.hp += healed;
          push(
            'heal',
            t('battle.log.ability_heal', lang, {
              ability: abilityName,
              target: participantLabel(target, lang),
              hp: healed,
            }),
            actorId,
            { targetId: target.id, healing: healed, abilityId: ability.id },
          );
        }

        if (ability.cure.length > 0 && target.id === actorId) {
          target.effects = target.effects.filter(
            (effect) => !ability.cure.some((kind) => kind === effect.kind),
          );
          push(
            'info',
            t('battle.log.ability_cure', lang, { ability: abilityName }),
            actorId,
            { abilityId: ability.id },
          );
        }

        if (!ability.effect || target.hp <= 0) continue;
        const effect = ability.effect;
        if (effect.kind === 'shield' || effect.kind === 'cover') {
          target.effects = target.effects.filter((entry) => entry.id !== effectSourceId);
          target.effects.push({
            id: effectSourceId,
            kind: 'buff',
            ttlRounds: effect.durationRounds,
            payload: { damageReduction: effect.damageReduction ?? 0 },
          });
          push(
            'info',
            t('battle.log.ability_shield', lang, {
              ability: abilityName,
              rounds: effect.durationRounds,
            }),
            actorId,
            { targetId: target.id, abilityId: ability.id },
          );
        } else if (effect.kind === 'crit') {
          player.effects = player.effects.filter((entry) => entry.id !== effectSourceId);
          player.effects.push({
            id: effectSourceId,
            kind: 'buff',
            ttlRounds: effect.durationRounds,
            payload: { critReady: 1 },
          });
          push(
            'info',
            t('battle.log.ability_use', lang, { ability: abilityName }),
            actorId,
            { abilityId: ability.id },
          );
        } else if (effect.kind === 'heal_boost') {
          player.effects = player.effects.filter((entry) => entry.id !== effectSourceId);
          player.effects.push({
            id: effectSourceId,
            kind: 'buff',
            ttlRounds: effect.durationRounds,
            payload: { healMult: effect.healMultiplier ?? 2 },
          });
          push(
            'info',
            t('battle.log.ability_use', lang, { ability: abilityName }),
            actorId,
            { abilityId: ability.id },
          );
        } else if (effect.kind === 'adrenaline') {
          player.ap += effect.apGain ?? 2;
          push(
            'info',
            t('battle.log.ability_use', lang, { ability: abilityName }),
            actorId,
            { abilityId: ability.id },
          );
        } else if (effect.kind === 'stealth') {
          target.effects = target.effects.filter((entry) => entry.id !== effectSourceId);
          target.effects.push({
            id: effectSourceId,
            kind: 'stealth',
            ttlRounds: effect.durationRounds,
            payload: {},
          });
          push(
            'info',
            t('battle.log.ability_use', lang, { ability: abilityName }),
            actorId,
            { abilityId: ability.id },
          );
        } else {
          applySpecialEffect(
            target,
            {
              kind: effect.kind,
              durationRounds: effect.durationRounds,
              damagePerRound: effect.damagePerRound,
              hitPenalty: effect.hitPenalty,
              apPenalty: effect.apPenalty,
            },
            effectSourceId,
            config,
          );
          const key = effect.kind === 'stun'
            ? 'battle.log.ability_stun'
            : effect.kind === 'blind'
              ? 'battle.log.ability_blind'
              : 'battle.log.ability_use';
          push(
            'info',
            t(key, lang, {
              ability: abilityName,
              target: participantLabel(target, lang),
            }),
            actorId,
            { targetId: target.id, abilityId: ability.id },
          );
        }
      }

      // v1.05: fire abilities with a hex footprint (Inferno) leave burning
      // ground in the target area, not just a burn debuff on whoever stood
      // there at cast time. Anyone stepping into the radius later burns too.
      if (center && ability.targeting === 'hex' && ability.effect?.kind === 'burn') {
        applyAreaEffect(
          next,
          {
            kind: 'burn',
            durationRounds: ability.effect.durationRounds,
            radius: ability.radius,
            damagePerRound: ability.effect.damagePerRound,
          },
          center,
          effectSourceId,
          config,
        );
      }

      if (ability.terrain && center) {
        next.map.obstacles.push({
          hex: center,
          type: ability.terrain.type,
          blocksLos: ability.terrain.blocksLos,
          blocksMove: ability.terrain.blocksMove,
          blocksMelee: ability.terrain.blocksMelee,
          image: ability.terrain.image,
          ttlRounds: ability.terrain.ttlRounds,
        });
        push(
          'info',
          t('battle.log.ability_barricade', lang, { ability: abilityName }),
          actorId,
          { center: { ...center }, abilityId: ability.id },
        );
      }
      break;
    }

    case 'aim': {
      const cost = config.apCosts.aim;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      player.ap -= cost;
      player.effects = player.effects.filter((e) => e.id !== 'aim');
      player.effects.push({
        id: 'aim',
        kind: 'buff',
        ttlRounds: 1,
        payload: { hitBonus: AIM_BONUS },
      });
      push('info', t('battle.log.aim', lang));
      break;
    }

    case 'reload': {
      if (!player.equipment.weaponId) return { ok: false, error: 'no_weapon' };
      const baseWeapon = findWeapon(items, player.equipment.weaponId);
      if (!baseWeapon) return { ok: false, error: 'unknown_item' };
      const weapon = effectiveWeapon(baseWeapon, player.weaponCondition, config.itemCondition);
      if (weapon.charges === undefined) return { ok: false, error: 'no_weapon' };
      const current = player.weaponCharges ?? 0;
      const needed = Math.max(0, weapon.charges - current);
      // v1.98: mastery discount, same rule as the shoot cost above.
      const reloadBase = config.apCosts[reloadCostKey(weapon.weaponCategory)];
      const reloadDiscount =
        params.playerBonuses?.weaponApDiscount?.[weapon.weaponCategory] ?? 0;
      const cost = Math.max(1, reloadBase - reloadDiscount);
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      // Legacy/manual fixtures without an ammo pool keep the old full-mag
      // reload; production battles always carry ammoReserve from start.ts.
      if (player.ammoReserve === undefined) {
        player.ap -= cost;
        player.weaponCharges = weapon.charges;
        player.energyShots = 0;
        player.effects = player.effects.filter((entry) => entry.id !== 'energy_overheat');
        push('info', t('battle.log.reload', lang, { weapon: t(weapon.nameKey, lang) }));
        break;
      }
      // v0.21: when a specific ammo item is selected, its own pool is the
      // reserve. The magazine rounds are already part of that total.
      const selected =
        player.ammoChoiceId && player.ammoPoolsByItem
          ? player.ammoPoolsByItem[player.ammoChoiceId]
          : undefined;
      const reserve =
        selected !== undefined
          ? Math.max(0, selected - current)
          : player.ammoReserve;
      if (needed > 0 && reserve <= 0) return { ok: false, error: 'no_ammo' };
      const loaded = Math.min(needed, reserve);
      player.ap -= cost;
      player.weaponCharges = current + loaded;
      player.ammoReserve = reserve - loaded;
      if (selected !== undefined) player.ammoTotal = selected;
      player.energyShots = 0;
      player.effects = player.effects.filter((entry) => entry.id !== 'energy_overheat');
      push('info', t('battle.log.reload', lang, { weapon: t(weapon.nameKey, lang) }));
      break;
    }

    case 'useItem': {
      const item = items.find((i) => i.id === action.itemId);
      if (!item || item.type !== 'consumable') return { ok: false, error: 'unknown_item' };
      const healAmount = item.effect.heal ?? 0;
      const cures: readonly string[] = item.effect.cure;
      const buff = item.effect.buff;
      const psiRestore = item.effect.psiRestore ?? 0;
      if (healAmount <= 0 && cures.length === 0 && !buff && psiRestore <= 0) {
        return { ok: false, error: 'unknown_item' };
      }
      const cost = config.apCosts.useItem;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      player.ap -= cost;

      let healed = 0;
      if (healAmount > 0) {
        const room = Math.max(0, player.hpMax - player.hp);
        // v0.3: the medic's heal_mult scales in-battle item healing as well.
        const professionMult = params.professionBonuses?.healMult ?? 1;
        // v1.98: perk split — Знахарь scales medicine, Сытый папа scales food.
        // Food is a consumable with a foodBuff; everything else is medicine.
        const perkMult = item.effect.foodBuff
          ? (params.playerBonuses?.foodHealMult ?? 1)
          : (params.playerBonuses?.medicineHealMult ?? 1);
        // v0.16: Double Action Medkit doubles the next consumable heal.
        const boost = Math.max(1, effectNumber(player.effects, 'healMult'));
        // v1.49: flat medkits fell behind high-level mob damage; scale item
        // healing with the character's level (same curve as out-of-battle use).
        const level = Math.max(1, params.playerLevel ?? 1);
        const levelMult = 1 + 0.06 * (level - 1);
        healed = Math.min(
          Math.floor(healAmount * levelMult * professionMult * perkMult * boost),
          room,
          next.healLimit.current,
        );
        player.hp += healed;
        next.healLimit.current -= healed;
        if (boost > 1) {
          player.effects = player.effects.filter(
            (e) => Number(e.payload?.healMult ?? 0) <= 0,
          );
        }
      }
      if (cures.length > 0) {
        player.effects = player.effects.filter((e) => !cures.includes(e.kind));
      }
      let restored = 0;
      if (psiRestore > 0) {
        const psiMax = player.psiMax ?? 0;
        restored = Math.min(psiRestore, Math.max(0, psiMax - (player.psi ?? 0)));
        player.psi = (player.psi ?? 0) + restored;
      }
      if (buff) {
        const ttl = item.effect.durationRounds ?? 1;
        // Re-using the same stim refreshes its duration instead of stacking.
        player.effects = player.effects.filter((e) => e.id !== item.id);
        player.effects.push({
          id: item.id,
          kind: 'buff',
          ttlRounds: ttl,
          payload: { apBonus: buff.apBonus },
        });
        player.ap += buff.apBonus;
      }

      const itemName = t(item.nameKey, lang);
      const itemMeta = { itemUse: item.id };
      if (buff) {
        push('info', t('battle.log.buff', lang, {
          item: itemName,
          ap: buff.apBonus,
          rounds: item.effect.durationRounds ?? 1,
        }), actorId, itemMeta);
      } else if (healed > 0) {
        push('heal', t('battle.log.heal', lang, { item: itemName, hp: healed }), actorId, itemMeta);
      } else if (restored > 0) {
        push('info', t('battle.log.psi_restore', lang, { item: itemName, psi: restored }), actorId, itemMeta);
      } else if (healAmount > 0) {
        push('info', t('battle.log.heal_limit_exceeded', lang, { item: itemName }), actorId, itemMeta);
      } else {
        push('heal', t('battle.log.heal', lang, { item: itemName, hp: 0 }), actorId, itemMeta);
      }
      break;
    }

    case 'selectAmmo': {
      if (!player.equipment.weaponId) return { ok: false, error: 'no_weapon' };
      const baseWeapon = findWeapon(items, player.equipment.weaponId);
      if (!baseWeapon || baseWeapon.charges === undefined || !baseWeapon.ammoType) {
        return { ok: false, error: 'no_weapon' };
      }
      const ammo = items.find((item) => item.id === action.itemId);
      if (!ammo || ammo.type !== 'ammo' || ammo.ammoType !== baseWeapon.ammoType) {
        return { ok: false, error: 'unknown_item' };
      }
      const total = player.ammoPoolsByItem?.[ammo.id] ?? 0;
      if (total <= 0) return { ok: false, error: 'no_ammo' };
      // Selecting the already active ammo must not act as a free reload or
      // reset the energy heat counter. Only an actual ammo change swaps the
      // loaded rounds.
      if (player.ammoChoiceId === ammo.id) break;
      const capacity =
        baseWeapon.charges + (player.weaponCondition?.magazine ?? 0);
      const loaded = Math.min(capacity, total);
      player.ammoChoiceId = ammo.id;
      player.ammoBonus = ammo.damageBonus ?? 0;
      player.ammoPenBonus = ammo.penBonus ?? 0;
      player.weaponCharges = loaded;
      player.ammoReserve = total - loaded;
      player.ammoTotal = total;
      player.ammoChoices = buildAmmoChoices(player, items, baseWeapon.ammoType);
      push('info', t('battle.log.ammo_select', lang, {
        ammo: t(ammo.nameKey, lang),
      }));
      break;
    }

    case 'switchWeapon': {
      const weapon = findWeapon(items, action.itemId);
      if (!weapon) return { ok: false, error: 'unknown_item' };
      const row = params.inventory?.find((entry) => entry.id === action.inventoryId);
      if (!row || row.itemId !== weapon.id) return { ok: false, error: 'unknown_item' };
      if (player.equipment.weaponInventoryId === row.id) {
        return { ok: false, error: 'already_equipped' };
      }
      if (weapon.handsRequired === 2 && hasEffect(player.effects, 'arm_broken')) {
        return { ok: false, error: 'arm_broken_two_handed' };
      }
      const cost = config.apCosts.switchWeapon;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      const loadout = loadoutForWeapon(
        row,
        weapon,
        params.inventory ?? [],
        items,
        player.ammoPools,
        player.ammoPoolsByItem,
      );
      player.ap -= cost;
      player.equipment.weaponId = weapon.id;
      player.equipment.weaponInventoryId = row.id;
      player.weaponCondition = loadout.condition;
      player.weaponCharges = loadout.weaponCharges;
      player.ammoReserve = loadout.ammoReserve;
      player.ammoTotal = loadout.ammoTotal;
      player.ammoBonus = loadout.ammoBonus;
      player.ammoPenBonus = loadout.ammoPenBonus;
      player.ammoChoiceId = loadout.ammoChoiceId;
      player.ammoChoices = loadout.ammoChoices;
      player.weaponShots = 0;
      player.weaponHits = 0;
      player.energyShots = 0;
      // Heat belongs to the weapon that produced it; switching to another gun
      // must not leave the -hit overheat debuff active.
      player.effects = player.effects.filter(
        (entry) => entry.id !== 'energy_overheat',
      );
      push('info', t('battle.log.weapon_switch', lang, { weapon: t(weapon.nameKey, lang) }));
      break;
    }

    case 'openCrate': {
      const crate = next.crates?.find((entry) => entry.id === action.crateId);
      if (!crate) return { ok: false, error: 'crate_not_found' };
      if (crate.opened) return { ok: false, error: 'crate_opened' };
      if (hexDistance(player.hex, crate.hex) > 1) {
        return { ok: false, error: 'crate_out_of_range' };
      }
      const cost = config.apCosts.openCrate;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      player.ap -= cost;
      crate.opened = true;
      crate.openedBy = player.id;
      const item = items.find((entry) => entry.id === crate.itemId);
      push(
        'info',
        t('battle.log.crate_opened', lang, {
          item: item ? t(item.nameKey, lang) : crate.itemId,
          qty: crate.qty,
        }),
        player.id,
        { crateId: crate.id, itemId: crate.itemId, qty: crate.qty },
      );
      crateLoot = { participantId: player.id, itemId: crate.itemId, qty: crate.qty };
      break;
    }

    case 'gather': {
      const patch = next.forageables?.find((entry) => entry.id === action.forageableId);
      if (!patch) return { ok: false, error: 'forage_not_found' };
      if (patch.gathered) return { ok: false, error: 'forage_gathered' };
      if (hexDistance(player.hex, patch.hex) > 1) {
        return { ok: false, error: 'forage_out_of_range' };
      }
      const cost = config.apCosts.gather ?? 2;
      if (player.ap < cost) return { ok: false, error: 'not_enough_ap' };
      player.ap -= cost;
      patch.gathered = true;
      patch.gatheredBy = player.id;
      const item = items.find((entry) => entry.id === patch.itemId);
      push(
        'info',
        t('battle.log.forage_gathered', lang, {
          item: item ? t(item.nameKey, lang) : patch.itemId,
          qty: patch.qty,
        }),
        player.id,
        { forageId: patch.id, itemId: patch.itemId, qty: patch.qty },
      );
      forageLoot = { participantId: player.id, itemId: patch.itemId, qty: patch.qty };
      break;
    }

    case 'flee': {
      // v1.89: the flee button is gone. Leaving the fight is earned by
      // reaching the escape zone and waiting (see the endTurn case), so a
      // direct flee action is always rejected.
      return { ok: false, error: 'cannot_flee' };
    }

    case 'endTurn': {
      // v1.89: escaping the fight means standing in the escape zone (the
      // leftmost column) for ESCAPE_ROUNDS round-end turns. Each turn inside
      // the zone advances the counter; leaving it resets the progress. The
      // second consecutive turn inside the zone ends the battle as 'fled'.
      if (isPlayerControlled(player)) {
        if (inEscapeZone(player.hex)) {
          const progress = (player.escapeProgress ?? 0) + 1;
          player.escapeProgress = progress;
          if (progress >= ESCAPE_ROUNDS) {
            next.status = 'fled';
            next.result = 'fled';
            next.phase = 'finished';
            push('flee', t('battle.log.escape_success', lang));
            break;
          }
          push('info', t('battle.log.escape_wait', lang, { progress: String(progress) }));
        } else {
          player.escapeProgress = 0;
        }
      }
      // v0.6-LAN: players act sequentially. Only when every living player has
      // ended the round do the mobs get control.
      player.turnDone = true;
      const nextPlayer = nextLivingPlayer(next, actorId);
      if (nextPlayer) {
        next.currentActorId = nextPlayer;
        next.phase = 'player_turn';
      } else {
        next.phase = 'enemy_turn';
      }
      break;
    }
  }

  checkBattleEnd(next, push, lang);
  if (next.status !== 'active') next.phase = 'finished';
  next.updatedAt = nowIso();

  return { ok: true, newState: next, logEntries: entries, weaponCategoryHit, crateLoot, forageLoot };
}

/**
 * Stage 5e: runs every living mob's turn, then starts a new round.
 * Pure and immutable; the API calls it after applyAction(endTurn).
 */
export function runEnemyTurn(params: {
  state: BattleState;
  config: BattleConfig;
  items: Item[];
  mobs: Mob[];
  rng: () => number;
  lang: Lang;
  // v0.2-B1a: the player's dodge perks weaken incoming mob shots.
  playerBonuses?: PerkBonuses;
  // v0.2-B2a: the player's profession armor bonus applies to incoming shots.
  professionBonuses?: Partial<ProfessionBonuses>;
  // v0.2-B3: the player's armor skill adds flat armor against mob shots.
  armorSkillBonus?: number;
}): { newState: BattleState; logEntries: BattleLogEntry[] } {
  const { state, config, items, mobs, rng, lang } = params;

  // Not the mobs' phase: return the state untouched, no log entries.
  if (state.phase === 'player_turn') {
    return { newState: structuredClone(state), logEntries: [] };
  }

  const next = structuredClone(state);
  const entries: BattleLogEntry[] = [];
  const push = (
    type: BattleLogType,
    text: string,
    actor = 'system',
    meta?: Record<string, unknown>,
  ): void => {
    const entry: BattleLogEntry = { round: next.round, actor, type, text, meta, createdAt: nowIso() };
    entries.push(entry);
    next.log.push(entry);
  };

  function resolvePendingMobAbility(
    mob: Participant,
    def: Mob,
    pending: NonNullable<Participant['pendingAbility']>,
    mobLabel: string,
  ): void {
    const mobSide = sideOf(mob);

    // v1.66: NPC thrown explosives and rocket launchers resolve as an area
    // telegraph: everyone on the opposing side inside the marked area takes
    // damage (the caster's own team is never hurt), and finite ammo is spent.
    if (pending.explosive && pending.itemId) {
      const item = items.find((entry) => entry.id === pending.itemId);
      if (!item || (item.type !== 'weapon' && item.type !== 'throwable')) return;
      // v1.70: holographic barrier deployables are player-only; NPCs never use them.
      if (item.type === 'throwable' && item.barrier) return;
      const source = pending.source === 'rocket' ? 'rocket' : 'throwable';
      const munitions = mob.munitions;
      if (!munitions) return;
      if (
        pending.source !== 'rocket' &&
        // v1.99.4: thrown explosives arc over any cover, rockets do not.
        !hasThrowPath({
          from: mob.hex,
          to: pending.targetHex,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        })
      ) {
        push(
          'miss',
          t('battle.log.mob_ability_miss', lang, {
            mob: mobLabel,
            ability: t(item.nameKey, lang),
          }),
          mob.id,
        );
        return;
      }
      const infinite = munitions.infinite === true;
      if (!infinite) {
        if (source === 'rocket') {
          if (munitions.rockets <= 0) return;
          mob.munitions = { ...munitions, rockets: munitions.rockets - 1 };
        } else {
          const have = munitions.throwables?.[item.id] ?? 0;
          if (have <= 0) return;
          const throwables = { ...(munitions.throwables ?? {}) };
          if (have <= 1) delete throwables[item.id];
          else throwables[item.id] = have - 1;
          mob.munitions = { ...munitions, throwables };
        }
      }
      const center = { ...pending.targetHex };
      const radius = Math.max(1, pending.radius || MOB_EXPLOSIVE_RADIUS);
      const projectileKind =
        source === 'rocket'
          ? 'rocket'
          : item.type === 'throwable' && item.effect?.kind === 'burn'
            ? 'molotov'
            : 'grenade';
      push(
        'info',
        t(
          source === 'rocket'
            ? 'battle.log.mob_explosive_rocket'
            : 'battle.log.mob_explosive_throw',
          lang,
          {
            mob: mobLabel,
            item: t(item.nameKey, lang),
            q: center.q,
            r: center.r,
          },
        ),
        mob.id,
        {
          ...(source === 'rocket' ? { shot: true } : { throw: true }),
          projectile: projectileKind,
          from: { ...mob.hex },
          to: { ...center },
          itemId: item.id,
          blast: { center: { ...center }, radius, kind: source === 'rocket' ? 'rocket' : 'grenade' },
        },
      );

      const isRocket = source === 'rocket';
      // v1.80: an NPC explosive is doubled again on top of the telegraph factor.
      // The thrower spends two of its turns on it and the marked area is fully
      // visible, so the punishment for staying inside has to be real.
      const explosiveMult = TELEGRAPH_DAMAGE_MULT * MOB_EXPLOSIVE_DAMAGE_MULT;
      const weapon = isRocket ? findWeapon(items, mob.equipment.weaponId) : null;
      const damageRange = isRocket
        ? { min: def.attack.min, max: def.attack.max }
        : item.type === 'throwable'
          ? item.damage
          : { min: 0, max: 0 };
      const neighborMult = isRocket
        ? config.specialWeapons.rocketBlast.neighborDamageMult
        : item.type === 'throwable'
          ? item.blast?.neighborDamageMult ?? 0.5
          : 0.5;
      const penetration = isRocket
        ? def.attack.pen
        : item.type === 'throwable'
          ? item.pen ?? 0
          : 0;
      const armorLevel = isRocket
        ? weapon
          ? weaponArmorLevel(weapon)
          : def.level
        : weaponArmorLevel(item);
      const components = isRocket
        ? def.attack.damageType
          ? attackDamageComponents(def.attack.damageType)
          : weapon
            ? weaponDamageComponents(weapon)
            : attackDamageComponents(undefined)
        : attackDamageComponents(undefined);
      // v1.72: explosives do not pick sides. A grenade, a molotov or a rocket
      // damages everyone inside the blast, the thrower's allies included — the
      // same rule the player already lives with. The AI decides where to aim;
      // the engine no longer filters teammates out.
      const caught = next.participants.filter(
        (p) => p.hp > 0 && hexDistance(p.hex, center) <= radius,
      );
      let hitCount = 0;
      for (const victim of caught) {
        if (victim.hp <= 0) continue;
        if (damageRange.max > 0) {
          const distance = hexDistance(center, victim.hex);
          const distanceMult = distance === 0 ? 1 : neighborMult;
          const rolled = rollDamage({
            weaponDamage: {
              min: Math.max(
                0,
                Math.round(damageRange.min * distanceMult * explosiveMult),
              ),
              max: Math.max(
                0,
                Math.round(damageRange.max * distanceMult * explosiveMult),
              ),
            },
            ammoBonus: 0,
            rng,
          });
          const rawDamage = resolveTypedDamage({
            baseDamage: rolled,
            components,
            target: victim,
            zone: 'torso',
            angle: 'front',
            items,
            config,
            rng,
            weaponLevel: armorLevel,
            pen: penetration,
            armorBonusFlat: targetArmorFlat(
              victim,
              (params.playerBonuses?.armorBonusFlat ?? 0) +
                (params.professionBonuses?.armorBonusFlat ?? 0),
            ),
            armorSkillBonus: params.armorSkillBonus ?? 0,
          });
          const reduction = clamp(effectNumber(victim.effects, 'damageReduction') / 100, 0, 0.9);
          const finalDamage = Math.max(0, Math.round(rawDamage * (1 - reduction)));
          const zoneResult = applyZoneDamage(victim, 'torso', finalDamage, {
            breakChance: 0,
            rng,
          });
          Object.assign(victim, zoneResult.newParticipant);
          push(
            'hit',
            t('battle.log.explosion_hit', lang, {
              target: participantLabel(victim, lang),
              dmg: finalDamage,
            }),
            mob.id,
            {
              targetId: victim.id,
              damage: finalDamage,
              itemId: item.id,
              center: { ...center },
            },
          );
          hitCount += 1;
          if (victim.hp === 0) {
            push(
              'death',
              t('battle.log.explosion_death', lang, {
                target: participantLabel(victim, lang),
              }),
              'system',
              { targetId: victim.id },
            );
            checkBattleEnd(next, push, lang);
          }
        }
      }
      if (item.type === 'throwable' && item.effect) {
        const spec: SpecialEffectSpec = {
          kind: item.effect.kind,
          durationRounds: item.effect.durationRounds,
          radius: item.effect.radius,
          damagePerRound: item.effect.damagePerRound,
        };
        if (item.effect.kind === 'smoke' || item.effect.kind === 'burn') {
          applyAreaEffect(next, spec, center, item.id, config);
          if (item.effect.kind === 'burn') {
            for (const victim of caught) {
              if (victim.hp <= 0) continue;
              applySpecialEffect(victim, spec, item.id, config);
            }
          }
        } else {
          const effectRadius = Math.max(0, item.effect.radius ?? 0);
          for (const victim of caught) {
            if (victim.hp <= 0) continue;
            if (hexDistance(center, victim.hex) > effectRadius) continue;
            applySpecialEffect(victim, spec, item.id, config);
          }
        }
      }
      if (hitCount === 0 && caught.length === 0) {
        push(
          'miss',
          t('battle.log.mob_ability_miss', lang, {
            mob: mobLabel,
            ability: t(item.nameKey, lang),
          }),
          mob.id,
        );
      }
      return;
    }

    const ability = (def.abilities ?? []).find((entry) => entry.id === pending.id);
    if (!ability) return;

    // v1.07: a line telegraph (robot laser or bandit aimed shot) resolves
    // along its line, not its stored target. Anyone on the opposing side still
    // standing on a path hex with clear LOS is hit; stepping out of the line,
    // losing LOS or killing the attacker before the next turn turns the shot
    // into a miss. Same-side units are never caught by an ally's line attack.
    // A piercing beam keeps going through targets.
    if (ability.kind === 'laser' || ability.kind === 'aimed_shot') {
      const isLaser = ability.kind === 'laser';
      const pathKeys = new Set(pending.path.map(hexKey));
      if (pathKeys.size === 0 && pending.axis.length > 0) {
        for (const hex of pending.axis) pathKeys.add(hexKey(hex));
      }
      const caught = next.participants.filter(
        (p) =>
          p.id !== mob.id &&
          p.hp > 0 &&
          sideOf(p) !== mobSide &&
          pathKeys.has(hexKey(p.hex)) &&
          hexDistance(mob.hex, p.hex) <= ability.range &&
          hasLineOfSight({
            from: mob.hex,
            to: p.hex,
            obstacles: next.map.obstacles,
            mapWidth: next.map.width,
            mapHeight: next.map.height,
          }),
      );
      const beamEnd =
        pending.axis[pending.axis.length - 1] ?? pending.targetHex;
      if (caught.length === 0) {
        push(
          'miss',
          t('battle.log.mob_ability_miss', lang, {
            mob: mobLabel,
            ability: t(ability.nameKey, lang),
          }),
          mob.id,
          {
            abilityId: ability.id,
            ...(isLaser ? { laser: 'full' } : {}),
            shot: true,
            to: { ...beamEnd },
          },
        );
      } else {
        const abilityWeapon = findWeapon(items, mob.equipment.weaponId);
        for (let index = 0; index < caught.length; index += 1) {
          const victim = caught[index]!;
          if (victim.hp <= 0) continue;
          const marked = isLaser && victim.effects.some(
            (effect) => effect.kind === 'debuff' && effect.payload?.laserMark === 1,
          );
          const markMult = marked ? LASER_MARK_MULT : 1;
          const damage = rollDamage({
            weaponDamage: {
              min: Math.max(
                0,
                Math.round(
                  def.attack.min * ability.damageMult * markMult * TELEGRAPH_DAMAGE_MULT,
                ),
              ),
              max: Math.max(
                0,
                Math.round(
                  def.attack.max * ability.damageMult * markMult * TELEGRAPH_DAMAGE_MULT,
                ),
              ),
            },
            ammoBonus: 0,
            rng,
          });
          const rawDamage = resolveTypedDamage({
            baseDamage: damage,
            components: isLaser
              ? [{ type: 'energy' as const, share: 1 }]
              : def.attack.damageType
                ? attackDamageComponents(def.attack.damageType)
                : abilityWeapon
                  ? weaponDamageComponents(abilityWeapon)
                  : attackDamageComponents(undefined),
            target: victim,
            zone: 'torso',
            angle: 'front',
            items,
            config,
            rng,
            weaponLevel: mob.mobLevel ?? def.level,
            pen: def.attack.pen,
            armorBonusFlat: targetArmorFlat(
              victim,
              (params.playerBonuses?.armorBonusFlat ?? 0) +
                (params.professionBonuses?.armorBonusFlat ?? 0),
            ),
            armorSkillBonus: params.armorSkillBonus ?? 0,
            energyArmorPierce: isLaser
              ? config.energyFamilies?.laser?.armorPierce ?? 0
              : 0,
          });
          const reduction = clamp(
            effectNumber(victim.effects, 'damageReduction') / 100,
            0,
            0.9,
          );
          const finalDamage = Math.max(0, Math.round(rawDamage * (1 - reduction)));
          const zoneResult = applyZoneDamage(victim, 'torso', finalDamage, {
            breakChance: LIMB_BREAK_CHANCE,
            rng,
          });
          Object.assign(victim, zoneResult.newParticipant);
          push(
            'hit',
            t('battle.log.mob_ability_hit', lang, {
              mob: mobLabel,
              ability: t(ability.nameKey, lang),
              dmg: finalDamage,
            }),
            mob.id,
            {
              targetId: victim.id,
              damage: finalDamage,
              abilityId: ability.id,
              ...(isLaser ? { laser: 'full' } : {}),
              ...(index === 0 ? { shot: true, to: { ...beamEnd } } : {}),
            },
          );
          if (isLaser && ability.markTarget && victim.hp > 0) {
            victim.effects = victim.effects.filter(
              (effect) => effect.id !== 'laser_mark',
            );
            victim.effects.push({
              id: 'laser_mark',
              kind: 'debuff',
              ttlRounds: 2,
              payload: { laserMark: 1 },
            });
          }
          if (victim.hp === 0) {
            push(
              'death',
              victim.kind === 'player'
                ? t('battle.log.player_died', lang)
                : t('battle.log.shoot_death', lang, {
                    target: participantLabel(victim, lang),
                  }),
              'system',
            );
            checkBattleEnd(next, push, lang);
          }
        }
      }
      // Cooldown starts when the beam actually fires. The end-of-turn tick
      // immediately decrements it once, so ability.cooldown rounds leave
      // (cooldown - 1) short-beam turns before the next lock.
      mob.abilityCooldowns = {
        ...(mob.abilityCooldowns ?? {}),
        [ability.id]: ability.cooldown,
      };
      return;
    }

    if (ability.kind === 'heal_allies') {
      const healAmount = Math.max(0, Math.round(ability.heal * TELEGRAPH_HEAL_MULT));
      const allies = next.participants.filter(
        (p) =>
          p.hp > 0 &&
          p.hp < p.hpMax &&
          sideOf(p) === mobSide &&
          hexDistance(p.hex, pending.targetHex) <= pending.radius,
      );
      for (const ally of allies) {
        const healed = Math.min(healAmount, ally.hpMax - ally.hp);
        if (healed <= 0) continue;
        ally.hp += healed;
        push(
          'heal',
          t('battle.log.mob_ability_heal', lang, {
            mob: mobLabel,
            ability: t(ability.nameKey, lang),
            target: participantLabel(ally, lang),
            heal: healed,
          }),
          mob.id,
          { targetId: ally.id, healing: healed, abilityId: ability.id },
        );
      }
      return;
    }

    if (ability.kind === 'rally_allies') {
      const allies = next.participants.filter(
        (p) =>
          p.hp > 0 &&
          sideOf(p) === mobSide &&
          hexDistance(p.hex, pending.targetHex) <= pending.radius,
      );
      const effectId = `mob_ability_${ability.id}`;
      for (const ally of allies) {
        ally.effects = ally.effects.filter((entry) => entry.id !== effectId);
        ally.effects.push({
          id: effectId,
          kind: 'buff',
          ttlRounds: ability.buffTtl,
          payload: { apBonus: ability.apBonus },
        });
      }
      push(
        'info',
        t('battle.log.mob_ability_rally', lang, {
          mob: mobLabel,
          ability: t(ability.nameKey, lang),
          bonus: ability.apBonus,
        }),
        mob.id,
        { abilityId: ability.id, allies: allies.map((a) => a.id) },
      );
      return;
    }

    // v1.65: area telegraphs affect every opposing participant inside the
    // marked area, not only the originally targeted participant.
    // v1.72 lore: a telegraph is a long, deliberate wind-up. The caster's own
    // team sees the marked zone, steps out of it, and the shot lands only on
    // enemies — unlike a grenade or a rocket, which blast everyone. Support
    // telegraphs heal allies only: healing nanites follow the biometric tag of
    // their own side and ignore the enemy.
    const caught = next.participants.filter(
      (p) =>
        p.hp > 0 &&
        sideOf(p) !== mobSide &&
        hexDistance(p.hex, pending.targetHex) <= pending.radius,
    );
    if (caught.length === 0) {
      push(
        'miss',
        t('battle.log.mob_ability_miss', lang, {
          mob: mobLabel,
          ability: t(ability.nameKey, lang),
        }),
        mob.id,
      );
      return;
    }

    const abilityWeapon = findWeapon(items, mob.equipment.weaponId);
    for (const victim of caught) {
      if (victim.hp <= 0) continue;
      const damage = rollDamage({
        weaponDamage: {
          min: Math.max(0, Math.round(def.attack.min * ability.damageMult * TELEGRAPH_DAMAGE_MULT)),
          max: Math.max(0, Math.round(def.attack.max * ability.damageMult * TELEGRAPH_DAMAGE_MULT)),
        },
        ammoBonus: 0,
        rng,
      });
      const rawDamage = resolveTypedDamage({
        baseDamage: damage,
        components: def.attack.damageType
          ? attackDamageComponents(def.attack.damageType)
          : abilityWeapon
            ? weaponDamageComponents(abilityWeapon)
            : attackDamageComponents(undefined),
        target: victim,
        zone: 'torso',
        angle: 'front',
        items,
        config,
        rng,
        weaponLevel: mob.mobLevel ?? def.level,
        pen: def.attack.pen,
        armorBonusFlat: targetArmorFlat(
          victim,
          (params.playerBonuses?.armorBonusFlat ?? 0) +
            (params.professionBonuses?.armorBonusFlat ?? 0),
        ),
        armorSkillBonus: params.armorSkillBonus ?? 0,
      });
      const reduction = clamp(effectNumber(victim.effects, 'damageReduction') / 100, 0, 0.9);
      const finalDamage = Math.max(0, Math.round(rawDamage * (1 - reduction)));
      const zoneResult = applyZoneDamage(victim, 'torso', finalDamage, {
        breakChance: LIMB_BREAK_CHANCE,
        rng,
      });
      Object.assign(victim, zoneResult.newParticipant);
      push(
        'hit',
        t('battle.log.mob_ability_hit', lang, {
          mob: mobLabel,
          ability: t(ability.nameKey, lang),
          dmg: finalDamage,
        }),
        mob.id,
        { targetId: victim.id, damage: finalDamage, abilityId: ability.id },
      );
      if (ability.effect && victim.hp > 0) {
        applySpecialEffect(
          victim,
          {
            kind: ability.effect.kind,
            durationRounds: ability.effect.ttlRounds,
            stunRounds: ability.effect.kind === 'stun' ? ability.effect.ttlRounds : undefined,
          },
          `mob_ability_${ability.id}`,
          config,
        );
      }
      if (victim.hp === 0) {
        push(
          'death',
          victim.kind === 'player'
            ? t('battle.log.player_died', lang)
            : t('battle.log.shoot_death', lang, {
                target: participantLabel(victim, lang),
              }),
          'system',
        );
        checkBattleEnd(next, push, lang);
      }
    }
  }

  // v0.5-fix: poison, bleed and fire tick at the start of the enemy turn,
  // before mobs act. Burn still honours the hex area; poison/bleed stay on the
  // participant and follow them.
  for (const participant of next.participants) {
    if (participant.hp <= 0) continue;
    const friendly = participant.kind === 'player' && sideOf(participant) === 'player';
    // v0.6: Poison addict removes poison entirely instead of reducing ticks.
    if (friendly && params.playerBonuses?.poisonImmune) {
      participant.effects = participant.effects.filter((effect) => effect.kind !== 'poison');
    }
    const ticks = influenceTicks(participant.effects, burnDamageAt(next, participant.hex));
    for (const tick of ticks) {
      if (participant.hp <= 0) break;
      // v0.6: Snake eater reduces poison damage per tick by 2-5.
      let tickDamage = tick.damage;
      if (tick.kind === 'poison' && friendly) {
        tickDamage = Math.max(
          0,
          tickDamage -
            randomBetween(
              (params.playerBonuses?.poisonResistMin ?? 0) +
                (participant.setPoisonResist ?? 0),
              (params.playerBonuses?.poisonResistMax ?? 0) +
                (participant.setPoisonResist ?? 0),
              rng,
            ),
        );
        if (tickDamage <= 0) continue;
      }
      const result = applyZoneDamage(participant, 'torso', tickDamage);
      Object.assign(participant, result.newParticipant);
      push(
        'info',
        t(influenceLogKey(tick.kind), lang, {
          target: participantLabel(participant, lang),
          dmg: tickDamage,
        }),
        participant.id,
        {
          targetId: participant.id,
          damage: tickDamage,
          influence: tick.kind,
          ...(tick.kind === 'burn' ? { burn: true } : {}),
        },
      );
    }
  }
  checkBattleEnd(next, push, lang);

  // v0.5: reset the previous turn's trail. A mob that does not move this turn
  // leaves an empty path, so a stale route cannot be replayed by the client.
  for (const participant of next.participants) {
    if (participant.kind === 'mob') participant.movePath = [];
  }

  for (const actorId of next.turnOrder) {
    if (actorId === PLAYER_ID) continue;
    if (next.status !== 'active') break;
    const mob = next.participants.find((p) => p.id === actorId);
    if (!mob || mob.kind !== 'mob' || mob.hp <= 0) continue;

    const def = mobs.find((m) => m.id === mob.refId) ?? null;
    const moveCost = movementCost(mob, mobMoveAp(def));
    const attackCost = mobAttackAp(def);
    const mobLabel = t(mob.mobNameKey ?? '', lang);
    const movePath: HexCoord[] = [{ ...mob.hex }];

    // spec-12: a flare flash or an explicit stun effect skips the turn. The
    // effect is consumed here and expires during the normal end-of-round tick.
    if (isStunned(mob.effects)) {
      if (pendingAbilitiesOf(mob).length > 0) {
        mob.pendingAbility = undefined;
        mob.pendingAbilities = undefined;
        push('info', t('battle.log.mob_ability_interrupted', lang, { mob: mobLabel }), mob.id);
      }
      push('info', t('battle.log.mob_stunned', lang, { mob: mobLabel }), mob.id);
      continue;
    }

    // Telegraphed actions resolve on the following enemy turn. A mob may have
    // planned two throws / launcher shots in one turn; all due telegraphs are
    // resolved in order and the mob does not act normally this turn.
    const pendingList = pendingAbilitiesOf(mob);
    if (pendingList.length > 0) {
      const due = pendingList.filter((pending) => pending.resolveRound <= next.round);
      for (const pending of due) {
        resolvePendingMobAbility(mob, def!, pending, mobLabel);
        if (next.status !== 'active') break;
      }
      if (due.length > 0) {
        const remaining = pendingList.filter((pending) => pending.resolveRound > next.round);
        if (remaining.length > 0) {
          mob.pendingAbilities = remaining;
          mob.pendingAbility = remaining[0];
        } else {
          mob.pendingAbility = undefined;
          mob.pendingAbilities = undefined;
        }
        if (next.status !== 'active') break;
      }
      continue;
    }

    // Fresh AP pool for the mob's turn (one move + one attack).
    mob.ap = Math.max(
      0,
      mob.apMax + effectNumber(mob.effects, 'apBonus') - effectNumber(mob.effects, 'apPenalty'),
    );

    // v0.16: Sneak hides every player-side participant for one enemy turn.
    const visiblePlayers = next.participants.filter(
      (p) =>
        p.hp > 0 &&
        sideOf(p) === 'player' &&
        !p.effects.some((effect) => effect.kind === 'stealth' && effect.ttlRounds > 0),
    );
    if (visiblePlayers.length === 0) {
      push('info', t('battle.log.mob_no_target', lang, { mob: mobLabel }), mob.id);
      continue;
    }

    // v0.66: an unaware enemy stays out of the fight until a player enters its
    // perception radius. Crouching halves that radius, so the player can slip
    // past a guard; firing a shot wakes the target and everyone nearby.
    if (next.context.missionStealth && mob.aware !== true) {
      const nearest = visiblePlayers.reduce((closest, participant) =>
        hexDistance(mob.hex, participant.hex) <
        hexDistance(mob.hex, closest.hex)
          ? participant
          : closest,
      );
      const reach = detectionRadius(mob, nearest.position);
      const sees = hexDistance(mob.hex, nearest.hex) <= reach &&
        hasLineOfSight({
          from: mob.hex,
          to: nearest.hex,
          obstacles: next.map.obstacles,
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        });
      if (!sees) continue;
      mob.aware = true;
      push('info', t('battle.log.mob_spotted', lang, { mob: mobLabel }), mob.id);
    }

    // Hard cap of 5 decisions per mob: protects against decision loops.
    for (
      let actionCount = 0;
      actionCount < 5 && mob.ap > 0 && next.status === 'active';
      actionCount++
    ) {
      const targetSide = sideOf(mob) === 'player' ? 'enemy' : 'player';
      const decision = decideMobAction({
        mob,
        state: next,
        items,
        mobs,
        config,
        rng,
        targetSide,
      });

      if (decision.type === 'wait') {
        // A mob with leftover AP after shooting or moving is not really idle;
        // logging "waits" there spammed the battle log (e.g. 14 AP patrols
        // spending 10 on a shot). Only report a wait when the mob could not
        // act at all this turn.
        if (actionCount === 0) {
          push('info', t('battle.log.mob_wait', lang, { mob: mobLabel }), mob.id);
        }
        break;
      }

      if (decision.type === 'move') {
        const check = canMoveTo({
          from: mob.hex,
          to: decision.to,
          obstacles: next.map.obstacles,
          occupiedHexes: next.participants
            .filter((p) => p.id !== mob.id && p.hp > 0)
            .map((p) => p.hex),
          mapWidth: next.map.width,
          mapHeight: next.map.height,
        });
        if (!check.ok) break;
        if (mob.ap < moveCost) break;
        const facing = facingToward(mob.hex, decision.to);
        mob.ap -= moveCost;
        mob.hex = { ...decision.to };
        movePath.push({ ...decision.to });
        if (facing !== null) mob.facing = facing;
        push(
          'info',
          t('battle.log.mob_move', lang, {
            mob: mobLabel,
            q: decision.to.q,
            r: decision.to.r,
          }),
          mob.id,
        );
        continue;
      }

      if (decision.type === 'heal') {
        if ((mob.medkitCharges ?? 0) <= 0) break;
        const cost = config.apCosts.useItem;
        if (mob.ap < cost) break;
        const medkit = items.find((item) => item.id === 'medkit');
        const heal =
          medkit && medkit.type === 'consumable'
            ? Math.max(1, medkit.effect.heal ?? 20)
            : 20;
        mob.ap -= cost;
        mob.medkitCharges = Math.max(0, (mob.medkitCharges ?? 1) - 1);
        const before = mob.hp;
        mob.hp = Math.min(mob.hpMax, mob.hp + heal);
        const healed = mob.hp - before;
        push('heal', t('battle.log.mob_medkit', lang, { mob: mobLabel, hp: healed }), mob.id, {
          heal: healed,
        });
        continue;
      }

      if (decision.type === 'explosive') {
        const item = items.find((entry) => entry.id === decision.itemId);
        if (!item || (item.type !== 'weapon' && item.type !== 'throwable')) break;
        if (item.type === 'throwable' && item.barrier) break;
        const secondItem = decision.second
          ? items.find((entry) => entry.id === decision.second!.itemId)
          : null;
        if (decision.second && !secondItem) break;
        if (secondItem && secondItem.type !== 'weapon' && secondItem.type !== 'throwable') break;
        if (secondItem?.type === 'throwable' && secondItem.barrier) break;
        const munitions = mob.munitions;
        if (!munitions) break;
        const infinite = munitions.infinite === true;
        const required = new Map<string, number>();
        required.set(item.id, (required.get(item.id) ?? 0) + 1);
        if (decision.second) {
          required.set(decision.second.itemId, (required.get(decision.second.itemId) ?? 0) + 1);
        }
        if (!infinite) {
          if (decision.source === 'rocket') {
            if (munitions.rockets < (decision.second ? 2 : 1)) break;
          } else {
            let ok = true;
            for (const [itemId, count] of required) {
              if ((munitions.throwables?.[itemId] ?? 0) < count) {
                ok = false;
                break;
              }
            }
            if (!ok) break;
          }
        }
        const cost1 = mobExplosiveActionCost(
          decision.source,
          item,
          config,
          attackCost,
        );
        const cost2 = decision.second && secondItem
          ? mobExplosiveActionCost(decision.source, secondItem, config, attackCost)
          : 0;
        const reload = decision.source === 'rocket' && decision.second
          ? mobRocketReloadCost(config)
          : 0;
        const totalCost = cost1 + reload + cost2;
        if (mob.ap < totalCost) break;
        const target = next.participants.find(
          (p) =>
            p.id === decision.targetId &&
            sideOf(p) === targetSide &&
            p.hp > 0,
        );
        if (!target) break;
        mob.ap -= totalCost;
        const makePending = (
          pendingItem: NonNullable<typeof item>,
          targetHex: HexCoord,
        ): NonNullable<Participant['pendingAbility']> => ({
          id: `mob_${decision.source}_${pendingItem.id}`,
          nameKey: pendingItem.nameKey,
          targetHex: { ...targetHex },
          targetId: target.id,
          radius: MOB_EXPLOSIVE_RADIUS,
          resolveRound: next.round + 1,
          harmless: false,
          explosive: true,
          source: decision.source,
          itemId: pendingItem.id,
          shape: 'circle',
          path: [],
          axis: [],
          width: 0,
        });
        const pendingList: NonNullable<Participant['pendingAbility']>[] = [
          makePending(item, decision.targetHex),
        ];
        if (decision.second && secondItem) {
          pendingList.push(makePending(secondItem, decision.second.targetHex));
        }
        mob.pendingAbilities = pendingList;
        mob.pendingAbility = pendingList[0];
        const cooldownKey = decision.source === 'rocket' ? 'mob_rocket' : 'mob_throw';
        const cooldown =
          decision.source === 'rocket' ? MOB_ROCKET_COOLDOWN : MOB_GRENADE_COOLDOWN;
        mob.abilityCooldowns = {
          ...(mob.abilityCooldowns ?? {}),
          [cooldownKey]: cooldown,
        };
        for (const pending of pendingList) {
          push(
            'info',
            t('battle.log.mob_telegraph', lang, {
              mob: mobLabel,
              ability: t(pending.nameKey, lang),
            }),
            mob.id,
            {
              itemId: pending.itemId,
              explosive: true,
              source: decision.source,
              targetHex: { ...pending.targetHex },
              radius: MOB_EXPLOSIVE_RADIUS,
            },
          );
        }
        break;
      }

      if (decision.type === 'shoot') {
        const target = next.participants.find(
          (p) => p.id === decision.targetId && sideOf(p) === targetSide && p.hp > 0,
        );
        if (!target) break;
        if (mob.ap < attackCost) break;
        if (!def) break;
        const weaponCell = findWeapon(items, mob.equipment.weaponId);
        // v1.66: NPCs never fire launchers as direct shots; the AI queues a
        // yellow explosive telegraph instead.
        if (isLauncherItem(weaponCell)) break;
        // v1.07: a short laser beam only reaches its shortRange and needs LOS.
        if (
          decision.maxRange !== undefined &&
          hexDistance(mob.hex, target.hex) > decision.maxRange
        ) {
          break;
        }
        if (
          decision.laserShort &&
          !hasLineOfSight({
            from: mob.hex,
            to: target.hex,
            obstacles: next.map.obstacles,
            mapWidth: next.map.width,
            mapHeight: next.map.height,
          })
        ) {
          break;
        }
        mob.ap -= attackCost;

        // v0.67: a bite/claw is not a gunshot. The client uses this flag to
        // play the melee swipe instead of a firearm sample.
        const mobWeapon = weaponCell;
        const mobMelee = decision.laserShort
          ? false
          : mobWeapon
            ? mobWeapon.weaponCategory === 'melee'
            : def.attack.range <= 1 || Boolean(def.attack.melee);
        const beamDamageScale = decision.damageMult ?? 1;

        const distance = hexDistance(mob.hex, target.hex);
        // v0.2-A3: mobs also bypass dodge on a back hit; the same angle is
        // used for armor below.
        const angle = getArmorAngle({
          attackerHex: mob.hex,
          targetHex: target.hex,
          targetFacing: target.facing,
        });
        const burst = Math.max(1, def.attack.burst ?? 1);
        let battleEnded = false;
        for (let shot = 0; shot < burst; shot++) {
          // The rest of the burst is not spent on a corpse.
          if (target.hp <= 0) break;

          const penalty = burstAccuracyPenalty(shot, config.burst);
          const chance = hitChance({
            perAttacker: mob.stats.per,
            agiTarget: target.stats.agi,
            zone: decision.zone,
            distanceHexes: distance,
            // Mob attacks have no spread modifier: 100 keeps the distance mod at 1.
            weapon: {
              range: effectiveWeaponRange(mob, def.attack.range),
              spread: 100,
              sniper: false,
            },
            positionAttacker: mob.position,
            positionTarget: target.position,
            coverTarget:
              target.position === 'cover' ||
              inArea(next, target.hex, 'smoke') ||
              target.effects.some((e) => e.kind === 'smoke'),
            config: config.hit,
            perConfig: config.per,
            sniperConfig: config.distance.sniper,
            attackerHitPenalty: effectNumber(mob.effects, 'hitPenalty') + penalty,
            targetDodgePenalty: effectNumber(target.effects, 'dodgePenalty'),
            angle,
            targetBonuses: {
              dodgeBonusFlat:
                (params.playerBonuses?.dodgeBonusFlat ?? 0) +
                (params.professionBonuses?.dodgeBonusFlat ?? 0) +
                (target.setDodgeFlat ?? 0),
            },
          });

        if (rng() * 100 >= chance.chance) {
          push('miss', t('battle.log.mob_shoot_miss', lang, { mob: mobLabel }), mob.id, {
            shot: true,
            targetId: target.id,
            ...(decision.laserShort ? { laser: 'short' } : {}),
            ...(mobMelee ? { melee: true } : {}),
          });
          continue;
        }

        let damage = rollDamage({
          weaponDamage: {
            min: Math.max(0, Math.round(def.attack.min * beamDamageScale)),
            max: Math.max(0, Math.round(def.attack.max * beamDamageScale)),
          },
          ammoBonus: 0,
          rng,
        });
        const crit = rollCrit({ intel: mob.stats.intel, config: config.damage, rng });
        if (crit) damage = applyCrit(damage, config.damage);
        damage = meleeDamage(mob, def.attack.range, damage);

        const armorValue = zoneArmorValue(target, decision.zone, items, config);
        if (armorValue > 0 && target.armorCondition?.[decision.zone]) {
          target.armorHits = {
            head: 0,
            torso: 0,
            arms: 0,
            legs: 0,
            ...target.armorHits,
            [decision.zone]: (target.armorHits?.[decision.zone] ?? 0) + 1,
          };
        }
        const rawDamage = resolveTypedDamage({
          baseDamage: damage,
          components: def.attack.damageType
            ? attackDamageComponents(def.attack.damageType)
            : mobWeapon
              ? weaponDamageComponents(mobWeapon)
              : attackDamageComponents(undefined),
          target,
          zone: decision.zone,
          angle,
          items,
          config,
          rng,
          weaponLevel: mob.mobLevel ?? def.level,
          pen: def.attack.pen,
          // v0.37-fix: the target participant owns the perk + profession flat;
          // the host bonus is only a fallback for hand-built states.
          armorBonusFlat: targetArmorFlat(
            target,
            (params.playerBonuses?.armorBonusFlat ?? 0) +
              (params.professionBonuses?.armorBonusFlat ?? 0),
          ),
          armorSkillBonus: params.armorSkillBonus ?? 0,
        });
        const reduction = clamp(effectNumber(target.effects, 'damageReduction') / 100, 0, 0.9);
        const finalDamage = Math.max(0, Math.round(rawDamage * (1 - reduction)));
        const zoneResult = applyZoneDamage(target, decision.zone, finalDamage, {
          breakChance: LIMB_BREAK_CHANCE,
          rng,
        });
        Object.assign(target, zoneResult.newParticipant);
        push(
          crit ? 'crit' : 'hit',
          t(
            crit
              ? 'battle.log.mob_shoot_crit'
              : mobMelee
                ? 'battle.log.mob_melee_hit'
                : 'battle.log.mob_shoot_hit',
            lang,
            {
              mob: mobLabel,
              dmg: finalDamage,
            },
          ),
          mob.id,
          {
            shot: true,
            targetId: target.id,
            damage: finalDamage,
            ...(decision.laserShort ? { laser: 'short' } : {}),
            ...(mobMelee ? { melee: true } : {}),
          },
        );
        const targetName = target.characterName ?? target.id;
        const zoneName = t(`ui.battle.zone_hp.${decision.zone}`, lang);
        if (zoneResult.instantBreak) {
          push(
            'info',
            t('battle.log.instant_break', lang, { target: targetName, zone: zoneName }),
            mob.id,
          );
        } else if (zoneResult.zoneBroke) {
          push(
            'info',
            t('battle.log.zone_broke', lang, { target: targetName, zone: zoneName }),
            mob.id,
          );
        }

        if (def.tags.includes('spore') && target.hp > 0) {
          // The end-of-round tick consumes one round immediately, so three
          // rounds here means two actual poison ticks.
          applySpecialEffect(target, { kind: 'poison', durationRounds: 3 }, 'spore_poison', config);
        }

        if (target.hp === 0) {
          push('death', t('battle.log.player_died', lang), 'system');
          checkBattleEnd(next, push, lang);
          if (next.status !== 'active') {
            battleEnded = true;
            break;
          }
        }
        }
        if (battleEnded) break;
        continue;
      }

      if (decision.type === 'telegraph') {
        const ability = (def?.abilities ?? []).find((entry) => entry.id === decision.abilityId);
        if (!ability || mob.ap < ability.apCost) break;
        mob.ap -= ability.apCost;
        const harmless = ability.kind === 'heal_allies' || ability.kind === 'rally_allies';
        mob.pendingAbility = {
          id: ability.id,
          nameKey: ability.nameKey,
          targetHex: { ...decision.targetHex },
          targetId: decision.targetId,
          radius: ability.radius,
          // Every telegraphed attack shows its area for one enemy turn and
          // resolves on the following enemy turn.
          resolveRound: next.round + 1,
          harmless,
          shape:
            ability.kind === 'laser' || ability.kind === 'aimed_shot' ? 'line' : 'circle',
          path: decision.path ? [...decision.path] : [],
          axis: decision.axis ? [...decision.axis] : [],
          width: decision.width ?? 0,
          explosive: false,
          source: 'ability',
        };
        mob.pendingAbilities = [mob.pendingAbility];
        // Lasers start their cooldown when the beam resolves, not while it is
        // being aimed; this keeps the short-beam phase after the shot.
        if (ability.kind !== 'laser') {
          mob.abilityCooldowns = {
            ...(mob.abilityCooldowns ?? {}),
            [ability.id]: ability.cooldown,
          };
        }
        if (ability.phase > (mob.bossPhase ?? 0)) {
          mob.bossPhase = ability.phase;
          push('system', t('battle.log.boss_phase', lang, { mob: mobLabel }), mob.id, {
            phase: ability.phase,
          });
        }
        push(
          'info',
          t(harmless ? 'battle.log.mob_support' : 'battle.log.mob_telegraph', lang, {
            mob: mobLabel,
            ability: t(ability.nameKey, lang),
          }),
          mob.id,
          {
            abilityId: ability.id,
            targetHex: { ...decision.targetHex },
            radius: ability.radius,
            harmless,
            ...(ability.kind === 'laser' || ability.kind === 'aimed_shot'
              ? {
                  shape: 'line',
                  path: decision.path ? [...decision.path] : [],
                  axis: decision.axis ? [...decision.axis] : [],
                }
              : {}),
          },
        );
        break;
      }

      // v0.21: mobs never flee. A coward profile only affects cover/approach;
      // the battle always ends with kills or player defeat.
      break;
    }
    if (movePath.length > 1) {
      mob.movePath = movePath;
      mob.moveSeq = (mob.moveSeq ?? 0) + 1;
    }
  }

  checkBattleEnd(next, push, lang);

  // v0.85: a battle that just ended must not advance the round or announce a
  // new round_start line after the victory/defeat log entry. Effect/cooldown
  // ticks still run so callers that inspect the final state see them expire.
  const battleActive = next.status === 'active';
  if (battleActive) next.round += 1;
  next.healLimit.current = Math.min(
    next.healLimit.max,
    next.healLimit.current + next.healLimit.regenPerRound,
  );
  for (const p of next.participants) {
    // v0.3: timed AP buffs (combat_stim) add to the start-of-round pool.
    // v0.16: Viper bite AP drain subtracts from the same pool.
    p.ap = Math.max(
      0,
      p.apMax + effectNumber(p.effects, 'apBonus') - effectNumber(p.effects, 'apPenalty'),
    );
    p.effects = p.effects
      .map((e) => (e.ttlRounds >= 999 ? e : { ...e, ttlRounds: e.ttlRounds - 1 }))
      .filter((e) => e.ttlRounds > 0);
  }
  // v0.16: psi barricades expire at the end of a round; static obstacles have
  // no ttlRounds and are never touched.
  next.map.obstacles = next.map.obstacles
    .map((obstacle) =>
      obstacle.ttlRounds === undefined
        ? obstacle
        : { ...obstacle, ttlRounds: obstacle.ttlRounds - 1 },
    )
    .filter((obstacle) => obstacle.ttlRounds === undefined || obstacle.ttlRounds > 0);
  next.areas = (next.areas ?? [])
    .map((area) => ({ ...area, ttlRounds: area.ttlRounds - 1 }))
    .filter((area) => area.ttlRounds > 0);
  for (const participant of next.participants) {
    if (!participant.abilityCooldowns) continue;
    participant.abilityCooldowns = Object.fromEntries(
      Object.entries(participant.abilityCooldowns)
        .map(([id, rounds]) => [id, Math.max(0, Number(rounds) - 1)])
        .filter(([, rounds]) => Number(rounds) > 0),
    );
  }
  for (const participant of next.participants) {
    if (participant.kind === 'player') participant.turnDone = false;
  }
  next.phase = battleActive ? 'player_turn' : 'finished';
  next.currentActorId = firstLivingPlayer(next) ?? PLAYER_ID;
  if (battleActive) {
    push('system', t('battle.log.round_start', lang, { n: next.round }), 'system');
  }
  next.updatedAt = nowIso();

  return { newState: next, logEntries: entries };
}

/**
 * XP awarded for the mobs killed in this battle (used by the API when the
 * fight ends in victory). Kept pure: the caller owns the character row.
 */
export function battleVictoryXp(params: {
  state: BattleState;
  mobs: Mob[];
  playerLevel: number;
  config: BattleConfig;
  // v0.2-B1a: player XP perks.
  xpBonusMult?: number;
}): number {
  let xp = 0;
  for (const p of params.state.participants) {
    if (p.kind !== 'mob' || p.hp > 0 || sideOf(p) !== 'enemy') continue;
    const mob = params.mobs.find((m) => m.id === p.refId);
    // v0.4 fix: elite/golden xpMult used to be a dead config field; boosted HP
    // was the only (accidental) reason elites gave more XP. Apply it explicitly.
    const variantMult = p.isGolden === true
      ? spawnConfigGolden(params.config.spawn).xpMult
      : p.isElite === true
        ? (mob?.elite?.xpMult ?? 2)
        : 1;
    xp += Math.round(
      xpForKill({
        mobHp: p.hpMax,
        mobLevel: p.mobLevel ?? mob?.level ?? 1,
        playerLevel: params.playerLevel,
        config: params.config.xp,
        xpBonusMult: params.xpBonusMult,
      }) * variantMult,
    );
  }
  // v1.49: an overleveled character repeating a low-band operation faces
  // scaled monsters but receives less XP, so low missions are not the best farm.
  const missionOvershoot = params.state.context.missionId !== undefined
    ? Math.max(0, params.state.context.missionScaleDelta ?? 0)
    : 0;
  if (missionOvershoot > 0) xp = Math.round(xp / (1 + missionOvershoot));
  return xp;
}

/** Highlight sets for the client: reachable hexes (move) or LOS hexes (shoot). */
export function battleHighlight(params: {
  state: BattleState;
  action: 'move' | 'shoot' | 'throw' | 'flare';
  config: BattleConfig;
  items: Item[];
  itemId?: string;
  actorId?: string;
  // v0.21: perk range bonuses must extend the highlighted aim area the same
  // way they extend the actual out_of_range check.
  playerBonuses?: PerkBonuses;
}): { reachable?: string[]; los?: string[] } {
  const { state, action, config, items } = params;
  const player = params.actorId
    ? state.participants.find((p) => p.id === params.actorId)
    : state.participants.find((p) => p.kind === 'player');
  if (!player || state.status !== 'active') return {};

  if (action === 'move') {
    const baseCost =
      player.position === 'run'
        ? config.apCosts.moveRun
        : player.position === 'crouch'
          ? config.apCosts.moveCrouch
          : config.apCosts.moveStand;
    const cost = movementCost(player, baseCost);
    const maxSteps = cost > 0 ? Math.floor(player.ap / cost) : 0;
    const reachable = reachableHexes({
      from: player.hex,
      maxSteps,
      obstacles: state.map.obstacles,
      occupiedHexes: state.participants.filter((p) => p.hp > 0 && p.id !== player.id).map((p) => p.hex),
      mapWidth: state.map.width,
      mapHeight: state.map.height,
    });
    return { reachable: [...reachable] };
  }

  let range: number;
  let melee = false;
  let projectile = false;
  if (action === 'throw') {
    const item = params.itemId ? items.find((entry) => entry.id === params.itemId) : undefined;
    if (!item || item.type !== 'throwable') return { los: [] };
    range = item.range;
    projectile = true;
  } else {
    const baseWeapon = findWeapon(items, player.equipment.weaponId);
    if (!baseWeapon) return { los: [] };
    if (action === 'flare' && baseWeapon.weaponCategory !== 'flare') return { los: [] };
    // v0.21: highlight the real range: instance upgrades, critical wear and
    // perk range all affect where the server accepts a shot.
    const weapon = effectiveWeapon(baseWeapon, player.weaponCondition, config.itemCondition);
    const perkRange = params.playerBonuses?.weaponRange?.[weapon.weaponCategory] ?? 0;
    range = effectiveWeaponRange(player, weapon.range + perkRange);
    melee = weapon.range === 1;
    projectile =
      action === 'shoot' &&
      (weapon.tags?.includes('launcher') === true ||
        weapon.tags?.includes('rocket') === true);
  }

  const los: string[] = [];
  for (let r = 0; r < state.map.height; r++) {
    for (let q = 0; q < state.map.width; q++) {
      const to = { q, r };
      if (hexDistance(player.hex, to) > range) continue;
      const pathOk = melee
        ? hasMeleePath({
            from: player.hex,
            to,
            obstacles: state.map.obstacles,
            mapWidth: state.map.width,
            mapHeight: state.map.height,
          })
        : true;
      const sightOk =
        melee ||
        (projectile
          ? hasProjectilePath({
              from: player.hex,
              to,
              obstacles: state.map.obstacles,
              mapWidth: state.map.width,
              mapHeight: state.map.height,
            })
          : hasLineOfSight({
              from: player.hex,
              to,
              obstacles: state.map.obstacles,
              mapWidth: state.map.width,
              mapHeight: state.map.height,
            }));
      if (pathOk && sightOk) {
        los.push(hexKey(to));
      }
    }
  }
  return { los };
}

// Re-export for the API layer.
export type { ActionError };
