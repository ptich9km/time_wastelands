// Stage 5a: builds the initial BattleState. No formulas, no actions.

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { calcApMax, calcHpMax, type Character } from '../entities/character';
import { psiMaxFor } from '../entities/psi';
import { getEquipped, getInventory, type EquippedEntry } from '../../db/inventory-repo';
import type { Mob } from '../../schemas/mobs';
import type { WorldFile } from '../../schemas/world';
import type { Item } from '../../schemas/items';
import type { BattleConfig } from '../../schemas/battle_config';
import { spawnConfigGolden } from '../../schemas/battle_config';
import type { DungeonMineConfig } from '../../schemas/dungeons';
import { scaleMobForMine } from './mine';
import { loadGameData } from '../../schemas/loader';
import type { Equipment, Obstacle, Participant, BattleState, HexCoord, BattleLogEntry } from './state';
import { initialZoneHp } from './formulas';
import { applyElite, applyGolden } from '../world/spawn';
import { ammoRoundCount, bestAmmoBonuses } from '../items/ammo';
import { qualityArmor, type ItemQuality } from '../items/quality';
import { resolveArmorClass, getArmorSetBonuses, type ArmorSetBonuses } from '../entities/armor-set';
import type { ArmorSetsFile } from '../../schemas/armor-sets';
import { carryCapacity, inventoryWeight, loadApPenalty } from '../items/weight';
import { equippedStatBonuses } from '../items/stat-bonuses';
import { t, type Lang } from '../../i18n';

// v0.4: the old 10x10 field was square and, inside the 960px page shell, the
// hexes read at ~33x38 px. The reference TimeZero battle window is 1004x400
// (2.5:1), so the default battlefield is now 16x8. That gives a 2.5:1 SVG
// viewBox and keeps the same encounter spacing at a much larger screen size.
const MAP_WIDTH = 16;
const MAP_HEIGHT = 8;
const PLAYER_SPAWN: HexCoord = { q: 4, r: 4 };
// Stage 10a-fix: packSizeByLevel can bring up to 16 mobs, so the spawn list
// covers sixteen hexes on the default 16x8 map.
const MOB_SPAWNS: HexCoord[] = [
  { q: 9, r: 4 },
  { q: 9, r: 3 },
  { q: 9, r: 5 },
  { q: 10, r: 4 },
  { q: 10, r: 3 },
  { q: 10, r: 5 },
  { q: 11, r: 4 },
  { q: 11, r: 3 },
  { q: 11, r: 5 },
  { q: 12, r: 4 },
  { q: 12, r: 3 },
  { q: 12, r: 5 },
  { q: 13, r: 4 },
  { q: 13, r: 3 },
  { q: 13, r: 5 },
  { q: 13, r: 2 },
];

const OBSTACLE_TYPES: Array<Omit<Obstacle, 'hex'>> = [
  { type: 'wall', blocksLos: true, blocksMove: true, blocksMelee: true, image: '/assets/obstacles/wall_slab.png' },
  { type: 'tree', blocksLos: true, blocksMove: true, blocksMelee: true, image: '/assets/obstacles/dead_pine.png' },
  { type: 'rock', blocksLos: true, blocksMove: true, blocksMelee: true, image: '/assets/obstacles/boulder.png' },
  { type: 'small_building', blocksLos: true, blocksMove: true, blocksMelee: true, image: '/assets/obstacles/wall_factory.png' },
  { type: 'barricade', blocksLos: false, blocksMove: true, blocksMelee: true, image: '/assets/obstacles/palisade.png' },
  { type: 'crate', blocksLos: false, blocksMove: true, blocksMelee: false, image: '/assets/obstacles/crate_wood.png' },
  { type: 'bush', blocksLos: false, blocksMove: false, blocksMelee: false, image: '/assets/obstacles/spore_tree.png' },
];

function hexKey(h: HexCoord): string {
  return `${h.q},${h.r}`;
}

// 3–4 random obstacles, never on spawn hexes and never duplicated.
function rollObstacles(spawns: HexCoord[]): Obstacle[] {
  const count = 3 + (Math.random() < 0.5 ? 1 : 0);
  const used = new Set(spawns.map(hexKey));
  const obstacles: Obstacle[] = [];
  while (obstacles.length < count) {
    const hex: HexCoord = {
      q: Math.floor(Math.random() * MAP_WIDTH),
      r: Math.floor(Math.random() * MAP_HEIGHT),
    };
    const key = hexKey(hex);
    if (used.has(key)) continue;
    used.add(key);
    const cfg = OBSTACLE_TYPES[Math.floor(Math.random() * OBSTACLE_TYPES.length)];
    obstacles.push({ hex, ...cfg });
  }
  return obstacles;
}

interface PlayerEquipmentState {
  equipment: Equipment;
  weaponCondition?: import('./state').ItemCondition;
  armorCondition?: {
    head?: import('./state').ItemCondition;
    torso?: import('./state').ItemCondition;
    arms?: import('./state').ItemCondition;
    legs?: import('./state').ItemCondition;
  };
  ammoTotal: number;
  weaponCharges?: number;
  ammoReserve?: number;
  ammoBonus: number;
  ammoPenBonus: number;
  ammoPools: Record<string, number>;
  ammoStart: Array<{ inventoryId: number; itemId: string; rounds: number }>;
  armorQuality: Partial<Record<'head' | 'torso' | 'arms' | 'legs', ItemQuality>>;
}

function rowCondition(
  row: EquippedEntry,
  item: Item | undefined,
): import('./state').ItemCondition | undefined {
  if (!item || (item.type !== 'weapon' && item.type !== 'armor')) return undefined;
  const base = item.durability;
  const max = row.durabilityMax ?? base;
  const current = row.durability ?? max;
  return {
    current,
    max,
    base,
    accuracy: row.upgradeAccuracy,
    magazine: row.upgradeMagazine,
    range: row.upgradeRange,
  };
}

function playerEquipment(
  db: Database.Database,
  items: Item[],
): PlayerEquipmentState {
  const equipped = getEquipped(db);
  const bySlot = new Map(equipped.map((e) => [e.slot, e]));
  const itemById = new Map(items.map((item) => [item.id, item]));
  const weaponRow = bySlot.get('weapon');
  const weapon = weaponRow ? itemById.get(weaponRow.itemId) : undefined;
  const weaponCondition = weaponRow ? rowCondition(weaponRow, weapon) : undefined;

  const armorEntries = equipped.filter((entry) => entry.slot !== 'weapon');
  const armorBest = new Map<string, { entry: EquippedEntry; item: Item; value: number }>();
  for (const entry of armorEntries) {
    const item = itemById.get(entry.itemId);
    if (!item || item.type !== 'armor') continue;
    const armor = qualityArmor(item.armor, entry.quality);
    for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
      const value = armor[zone];
      const current = armorBest.get(zone);
      if (value > (current?.value ?? -1)) {
        armorBest.set(zone, { entry, item, value });
      }
    }
  }
  const armorRows = {
    head: armorBest.get('head')?.entry,
    torso: armorBest.get('torso')?.entry,
    arms: armorBest.get('arms')?.entry,
    legs: armorBest.get('legs')?.entry,
  };
  const armorCondition: NonNullable<PlayerEquipmentState['armorCondition']> = {};
  const armorInventoryIds = {
    head: armorRows.head?.inventoryId ?? null,
    torso: armorRows.torso?.inventoryId ?? null,
    arms: armorRows.arms?.inventoryId ?? null,
    legs: armorRows.legs?.inventoryId ?? null,
  };
  const armorQuality: NonNullable<PlayerEquipmentState['armorQuality']> = {};
  for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
    const row = armorRows[zone];
    if (!row) continue;
    const item = itemById.get(row.itemId);
    const condition = rowCondition(row, item);
    if (condition) armorCondition[zone] = condition;
    armorQuality[zone] = row.quality;
  }

  // v0.5: honest ammo. The starting pool is every loose round of the weapon's
  // caliber; the magazine is loaded from that same pool.
  let ammoTotal = 0;
  let weaponCharges: number | undefined;
  let ammoReserve: number | undefined;
  let ammoBonus = 0;
  let ammoPenBonus = 0;
  const ammoPools: Record<string, number> = {};
  const ammoStart: Array<{ inventoryId: number; itemId: string; rounds: number }> = [];
  const inventoryRows = getInventory(db);
  for (const row of inventoryRows) {
    const ammo = itemById.get(row.itemId);
    if (!ammo || ammo.type !== 'ammo') continue;
    const rounds = ammoRoundCount(row, ammo.charges);
    if (rounds <= 0) continue;
    ammoPools[ammo.ammoType] = (ammoPools[ammo.ammoType] ?? 0) + rounds;
    ammoStart.push({ inventoryId: row.id, itemId: row.itemId, rounds });
  }
  if (weapon?.type === 'weapon' && weapon.charges !== undefined && weapon.ammoType) {
    for (const row of inventoryRows) {
      if (row.equippedSlot !== null) continue;
      const ammo = itemById.get(row.itemId);
      if (ammo?.type === 'ammo' && ammo.ammoType === weapon.ammoType) {
        ammoTotal += ammoRoundCount(row, ammo.charges);
      }
    }
    const bonuses = bestAmmoBonuses(inventoryRows, items, weapon.ammoType);
    ammoBonus = bonuses.damageBonus;
    ammoPenBonus = bonuses.penBonus;
    const capacity = weapon.charges + (weaponCondition?.magazine ?? 0);
    weaponCharges = Math.min(capacity, ammoTotal);
    ammoReserve = ammoTotal - weaponCharges;
  }

  return {
    equipment: {
      weaponId: weaponRow?.itemId ?? null,
      armor: {
        head: armorRows.head?.itemId ?? null,
        torso: armorRows.torso?.itemId ?? null,
        arms: null,
        legs: armorRows.legs?.itemId ?? null,
      },
      weaponInventoryId: weaponRow?.inventoryId ?? null,
      armorInventoryIds,
    },
    weaponCondition,
    armorCondition,
    ammoTotal,
    weaponCharges,
    ammoReserve,
    ammoBonus,
    ammoPenBonus,
    ammoPools,
    ammoStart,
    armorQuality,
  };
}

export interface PlayerParticipantOptions {
  id: string;
  side: 'player' | 'enemy';
  hex: HexCoord;
  initiativeBonusFlat?: number;
  carryCapacityMult?: number;
}

/**
 * v0.6-LAN: shared battles reuse the exact same character-to-participant
 * conversion for the host and every joined player. The caller must run inside
 * the target character's request context because equipment/inventory repos are
 * context-scoped.
 */
export function buildPlayerParticipant(
  db: Database.Database,
  character: Character,
  items: Item[],
  options: PlayerParticipantOptions,
  armorSets?: ArmorSetsFile,
): Participant {
  const equippedState = playerEquipment(db, items);
  const equipment = equippedState.equipment;
  // v0.6: a completed set adds small stat bonuses. END is special because it
  // raises HP/AP: apply the delta on top of the persisted perk/profession max.
  // v0.9: partial sets add flat HP/AP and dodge on top of that.
  const setBonuses: ArmorSetBonuses = getArmorSetBonuses(db, armorSets);
  const gear = equippedStatBonuses(getEquipped(db), items);
  const stats = {
    str: character.str + gear.str + (setBonuses.stats.str ?? 0),
    agi: character.agi + gear.agi + (setBonuses.stats.agi ?? 0),
    int: character.int + gear.int + (setBonuses.stats.int ?? 0),
    end: character.end + gear.end + (setBonuses.stats.end ?? 0),
    per: character.per + gear.per + (setBonuses.stats.per ?? 0),
    intel: character.intel + gear.intel + (setBonuses.stats.intel ?? 0),
  };
  const hpDelta = calcHpMax(stats.end) - calcHpMax(character.end);
  const apDelta = calcApMax(stats.end) - calcApMax(character.end);
  const hpMax = character.hp_max + hpDelta + setBonuses.hpFlat;
  const hpCurrent = Math.min(
    character.hp_current + Math.max(0, hpDelta + setBonuses.hpFlat),
    hpMax,
  );
  const itemById = new Map(items.map((item) => [item.id, item]));
  const usedWeight = inventoryWeight(getInventory(db), itemById);
  const maxWeight = carryCapacity(stats.str, options.carryCapacityMult ?? 1);
  const loadPenalty = loadApPenalty(usedWeight, maxWeight);
  const apMax = Math.max(
    1,
    character.ap_max +
      apDelta +
      setBonuses.apFlat +
      (options.initiativeBonusFlat ?? 0) -
      loadPenalty,
  );
  // v0.5: the magazine starts loaded from the real ammo pool, not for free.
  const weaponCharges = equippedState.weaponCharges;

  return {
    id: options.id,
    kind: 'player',
    refId: String(character.id),
    stats,
    hp: hpCurrent,
    hpMax,
    zoneHp: initialZoneHp(hpMax, hpCurrent),
    ap: apMax,
    apMax,
    setArmorFlat: setBonuses.armorFlat || undefined,
    setPoisonResist: setBonuses.poisonResist || undefined,
    setDodgeFlat: setBonuses.dodgeFlat || undefined,
    armorQuality: equippedState.armorQuality,
    armorClass: resolveArmorClass(getEquipped(db), items, setBonuses) ?? undefined,
    hex: { ...options.hex },
    position: 'stand',
    facing: 0,
    equipment,
    weaponCharges,
    ammoReserve: equippedState.ammoReserve,
    ammoTotal: equippedState.ammoTotal,
    ammoBonus: equippedState.ammoBonus,
    ammoPenBonus: equippedState.ammoPenBonus,
    ammoPools: equippedState.ammoPools,
    ammoStart: equippedState.ammoStart,
    weaponCondition: equippedState.weaponCondition,
    armorCondition: equippedState.armorCondition,
    weaponShots: 0,
    weaponHits: 0,
    armorHits: { head: 0, torso: 0, arms: 0, legs: 0 },
    psi: Math.min(character.psi_current, psiMaxFor(character)),
    psiMax: psiMaxFor(character),
    abilityCooldowns: {},
    effects: [],
    characterName: character.name,
    level: character.level,
    gender: character.gender === 'female' ? 'female' : 'male',
    side: options.side,
    turnDone: false,
  };
}

export function buildBattleState(
  db: Database.Database,
  world: WorldFile,
  character: Character,
  mobs: Mob[],
  lang: Lang,
  items: Item[] = [],
  isElite: boolean[] = [],
  battleConfig?: BattleConfig,
  // v0.2-B1c-fix: initiative_bonus_flat is simplified to bonus starting AP.
  // The engine still runs player-then-mobs; see README Backlog.
  initiativeBonusFlat = 0,
  // v0.4: golden flags; appended last so existing positional callers stay valid.
  isGolden: boolean[] = [],
  // v0.6: missions are fought on the operation's battlefield while the
  // character keeps standing in the enlistment city.
  locationIdOverride?: string,
  // v0.6: mine depth scaling. The cell can outlevel the player by design.
  mine?: { depth: number; config: DungeonMineConfig },
  // v0.6 economy: caravan interception. The battle is fought at the caravan's
  // road location while the character stays in the destination city.
  caravanId?: number,
  // v0.6: armor set catalog; appended last so existing positional callers stay valid.
  armorSets?: ArmorSetsFile,
  // v0.8: inventory weight penalty. Callers that know the profession pass its
  // carry multiplier; the default keeps old callers neutral.
  carryCapacityMult = 1,
  // v0.11: fixed world blockade. Appended after the carry multiplier so old
  // positional callers remain valid.
  blockadeId?: string,
): BattleState {
  const spawns = [PLAYER_SPAWN, ...MOB_SPAWNS.slice(0, mobs.length)];
  const now = new Date().toISOString();
  const battleLocationId = locationIdOverride ?? character.location_id;
  const location = world.locations.find((l) => l.id === battleLocationId);
  const player = buildPlayerParticipant(db, character, items, {
    id: 'player',
    side: 'player',
    hex: PLAYER_SPAWN,
    initiativeBonusFlat,
    carryCapacityMult,
  }, armorSets);

  // v0.4: golden wins over elite if both flags somehow arrive from a caller.
  // The config is resolved once: loadGameData() reads every data file.
  const effectiveConfig = battleConfig ?? loadGameData(path.resolve('data')).battleConfig;
  const goldenCfg = spawnConfigGolden(effectiveConfig.spawn);
  const isGoldenFinal = mobs.map((_, i) => isGolden[i] === true);
  const isEliteFinal = mobs.map((_, i) => isElite[i] === true && !isGoldenFinal[i]);

  const mobParticipants: Participant[] = mobs.map((mob, i) => {
    const golden = isGoldenFinal[i];
    const elite = isEliteFinal[i];
    const scaled = mine ? scaleMobForMine(mob, mine.depth, mine.config) : mob;
    const effective = golden ? applyGolden(scaled, true, goldenCfg) : applyElite(scaled, elite);
    return {
      id: `mob_${i + 1}`,
      kind: 'mob',
      refId: effective.id,
      ...(effective.spriteId ? { spriteId: effective.spriteId } : {}),
      stats: { ...effective.stats },
      hp: effective.hp,
      hpMax: effective.hp,
      zoneHp: initialZoneHp(effective.hp),
      // Stage 5e: a mob's AP pool is one move + one attack (pipe_rat: 4 + 8 = 12).
      ap: effective.moveAp + effective.attackAp,
      apMax: effective.moveAp + effective.attackAp,
      hex: MOB_SPAWNS[i],
      position: 'stand',
      // Mobs spawn to the east and look west, toward the player.
      facing: 3,
      equipment: {
        weaponId: effective.equipment?.weaponId ?? null,
        armor: effective.equipment?.armor ?? {
          head: null,
          torso: null,
          arms: null,
          legs: null,
        },
      },
      effects: [],
      mobLevel: effective.level,
      mobNameKey: effective.nameKey,
      ...(effective.tags.includes('human') ? { isHuman: true } : {}),
      ...(elite ? { isElite: true } : {}),
      ...(golden ? { isGolden: true } : {}),
    };
  });

  // Stage 10a: the healing cap now comes from battle.json (1.2× by default).
  const healConfig = effectiveConfig.healLimit;
  const healMax = Math.floor(character.hp_max * healConfig.startMult);
  const target = t(mobs[0].nameKey, lang);

  const log: BattleLogEntry[] = [
    {
      round: 1,
      actor: 'system',
      type: 'system',
      text: t('battle.start', lang, { target }),
      createdAt: now,
    },
  ];
  for (const mob of mobs.filter((_, i) => isEliteFinal[i])) {
    log.push({
      round: 1,
      actor: 'system',
      type: 'system',
      text: t('battle.log.elite_spawn', lang, { mob: t(mob.nameKey, lang) }),
      createdAt: now,
    });
  }
  for (const mob of mobs.filter((_, i) => isGoldenFinal[i])) {
    log.push({
      round: 1,
      actor: 'system',
      type: 'system',
      text: t('battle.log.golden_spawn', lang, { mob: t(mob.nameKey, lang) }),
      createdAt: now,
    });
  }

  return {
    id: randomUUID(),
    round: 1,
    status: 'active',
    phase: 'player_turn',
    map: { width: MAP_WIDTH, height: MAP_HEIGHT, obstacles: rollObstacles(spawns) },
    participants: [player, ...mobParticipants],
    turnOrder: ['player', ...mobParticipants.map((m) => m.id)],
    currentActorId: 'player',
    log,
    context: {
      locationId: battleLocationId,
      isAmbush: false,
      cover: location?.cover ?? false,
      timeOfDay: 'day',
      hostCharacterId: character.id,
      mode: 'solo',
      ...(mine ? { mine } : {}),
      ...(caravanId !== undefined ? { caravanId } : {}),
      ...(blockadeId !== undefined ? { blockadeId } : {}),
    },
    apCosts: effectiveConfig.apCosts,
    healLimit: {
      current: healMax,
      max: healMax,
      regenPerRound: Math.floor(character.hp_max * healConfig.regenPerRoundMult),
    },
    createdAt: now,
    updatedAt: now,
  };
}
