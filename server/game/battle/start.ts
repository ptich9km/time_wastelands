// Stage 5a: builds the initial BattleState. No formulas, no actions.

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { calcApMax, calcHpMax, type Character } from '../entities/character';
import { mobNpcApMax, mobNpcHpMax } from '../entities/npc-stats';
import type { ApCosts } from '../../schemas/battle_config';

/**
 * v1.98: weapon mastery perk discount on the AP cost table. Shoot and reload
 * costs of the perk's category lose `discount` AP (floor 1). Returns the same
 * table when no discount is set. The engine applies the identical rule via
 * `playerBonuses.weaponApDiscount` — keep both in sync.
 */
export function applyWeaponApDiscount(
  apCosts: ApCosts,
  discount?: Record<string, number>,
): ApCosts {
  if (!discount || Object.keys(discount).length === 0) return apCosts;
  const out = { ...apCosts };
  for (const [category, value] of Object.entries(discount)) {
    if (!(value > 0)) continue;
    const cap = category.charAt(0).toUpperCase() + category.slice(1);
    for (const key of [`shoot${cap}`, `reload${cap}`]) {
      const base = (out as Record<string, number>)[key];
      if (typeof base === 'number') {
        (out as Record<string, number>)[key] = Math.max(1, base - value);
      }
    }
  }
  return out;
}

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
import { hexNeighbors } from './hex';
import { ammoRoundCount } from '../items/ammo';
import { deriveMobMunitions } from './mob-munitions';
import { qualityArmor, type ItemQuality } from '../items/quality';
import { armorConditionValue } from '../items/condition';
import { armorPlateBonuses, armorPlatesFromCondition } from '../items/armor-plates';
import { armorRadiationProtection } from '../entities/radiation';
import { getCharacterPerks, getPerkBonuses } from '../entities/perk';
import type { Perk } from '../../schemas/perks';
import { resolveArmorClass } from '../entities/armor-set';
import type { ArmorSetsFile } from '../../schemas/armor-sets';
import { carryCapacity, inventoryWeight, loadApPenalty } from '../items/weight';
import { getBackpackBonus } from '../items/capacity';
import { getCharacterStatsView } from '../entities/character-stats';
import { t, type Lang } from '../../i18n';

// v0.4: the old 10x10 field was square and, inside the 960px page shell, the
// hexes read at ~33x38 px. The reference TimeZero battle window is 1004x400
// (2.5:1), so the default battlefield is now 16x8. That gives a 2.5:1 SVG
// viewBox and keeps the same encounter spacing at a much larger screen size.
const MAP_WIDTH = 16;
const MAP_HEIGHT = 8;
const PLAYER_SPAWN: HexCoord = { q: 4, r: 4 };

// v0.21: the Arena stays small, but field encounters, dungeons and missions use
// a wider battlefield. The map renders at natural size and scrolls horizontally
// so tokens keep the same pixel size instead of shrinking to fit the screen.
export const ARENA_MAP_SIZE = { width: 16, height: 8 } as const;
export const FIELD_MAP_SIZE = { width: 32, height: 16 } as const;
const FIELD_PLAYER_SPAWN: HexCoord = { q: 10, r: 8 };
// v0.21: friendly NPCs stand next to the player, not among the enemy spawns.
const ARENA_ALLY_SPAWN: HexCoord = { q: 6, r: 4 };
// The friendly stalker stands between the player and the attackers, so the
// ambush is a fight to help them, not another pack running straight at you.
const FIELD_ALLY_SPAWNS: HexCoord[] = [
  { q: 13, r: 8 },
  { q: 13, r: 7 },
];
const FIELD_MOB_SPAWNS: HexCoord[] = [
  { q: 18, r: 8 },
  { q: 19, r: 7 },
  { q: 19, r: 9 },
  { q: 20, r: 8 },
  { q: 20, r: 6 },
  { q: 20, r: 10 },
  { q: 21, r: 7 },
  { q: 21, r: 9 },
  { q: 22, r: 8 },
  { q: 22, r: 6 },
  { q: 22, r: 10 },
  { q: 23, r: 7 },
  { q: 23, r: 9 },
  { q: 24, r: 8 },
  { q: 24, r: 6 },
  { q: 24, r: 10 },
];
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
  { type: 'wall', blocksLos: true, blocksMove: true, blocksMelee: true, blocksProjectile: true, image: '/assets/obstacles/wall_slab.png' },
  { type: 'tree', blocksLos: true, blocksMove: true, blocksMelee: true, blocksProjectile: false, image: '/assets/obstacles/dead_pine.png' },
  { type: 'rock', blocksLos: true, blocksMove: true, blocksMelee: true, blocksProjectile: false, image: '/assets/obstacles/boulder.png' },
  { type: 'small_building', blocksLos: true, blocksMove: true, blocksMelee: true, blocksProjectile: true, image: '/assets/obstacles/wall_factory.png' },
  { type: 'barricade', blocksLos: false, blocksMove: true, blocksMelee: true, blocksProjectile: true, image: '/assets/obstacles/palisade.png' },
  { type: 'crate', blocksLos: false, blocksMove: true, blocksMelee: false, blocksProjectile: false, image: '/assets/obstacles/crate_wood.png' },
  { type: 'bush', blocksLos: false, blocksMove: false, blocksMelee: false, blocksProjectile: false, image: '/assets/obstacles/spore_tree.png' },
];

// v1.97.1: image variants per obstacle type. Every placed obstacle picks one
// at random, so a crate field mixes closed/open/stacked crates and a wall
// line mixes slab/brick/steel segments instead of one cloned sprite.
const OBSTACLE_VARIANTS: Record<string, string[]> = {
  wall: [
    '/assets/obstacles/wall_slab.png',
    '/assets/obstacles/wall_brick.png',
    '/assets/obstacles/wall_steel.png',
    '/assets/obstacles/wall_ruined.png',
    '/assets/obstacles/wall_concrete_seg.png',
    '/assets/obstacles/wall_fence_steel.png',
    '/assets/obstacles/wall_fence_scrap.png',
  ],
  crate: [
    '/assets/obstacles/crate_wood.png',
    '/assets/obstacles/crate_closed.png',
    '/assets/obstacles/crate_open.png',
    '/assets/obstacles/crate_stack.png',
    '/assets/obstacles/crate_barricade.png',
    '/assets/obstacles/crate_metal.png',
    '/assets/obstacles/supply_box.png',
    '/assets/obstacles/supply_crate.png',
    '/assets/obstacles/ammo_box.png',
    '/assets/obstacles/oil_barrel.png',
    '/assets/obstacles/barrel_pair.png',
  ],
  rock: [
    '/assets/obstacles/boulder.png',
    '/assets/obstacles/rubble.png',
    '/assets/obstacles/concrete_rubble.png',
  ],
  barricade: [
    '/assets/obstacles/palisade.png',
    '/assets/obstacles/sandbag_stack.png',
    '/assets/obstacles/sandbag_stack2.png',
    '/assets/obstacles/concrete_barrier.png',
    '/assets/obstacles/barrel_stack.png',
    '/assets/obstacles/tire_stack.png',
  ],
  tree: [
    '/assets/obstacles/dead_pine.png',
    '/assets/obstacles/leaning_trunk.png',
    '/assets/obstacles/charred_trunk.png',
  ],
  bush: [
    // v1.97.4: mushrooms/fungus only. dense_conifer here made real tree
    // obstacles and bushes look alike ("firs the size of mushrooms").
    '/assets/obstacles/spore_tree.png',
  ],
};

function obstacleImage(type: string | undefined, fallback?: string): string {
  const variants = OBSTACLE_VARIANTS[type ?? ''];
  if (!variants || variants.length === 0) return fallback ?? '/assets/obstacles/rubble.png';
  return variants[Math.floor(Math.random() * variants.length)];
}

function hexKey(h: HexCoord): string {
  return `${h.q},${h.r}`;
}

/**
 * v0.65: generated online-simulation NPCs (location stubs, world agents,
 * faction patrols) above level 3 carry one medkit for the AI self-heal.
 * v1.19: world agents always carry medkits (scaled by level), even at low
 * levels, because the cast starts at levels 1-3 and needs its kit in battle.
 * Ordinary data mobs and bosses keep their scripted abilities only.
 */
function medkitChargesFor(mob: Mob): number {
  if (mob.tags.includes('agent')) {
    return Math.min(3, 1 + Math.floor(mob.level / 7));
  }
  if (mob.level < 4) return 0;
  return mob.tags.some((tag) => tag === 'stub' || tag === 'patrol') ? 1 : 0;
}

/**
 * v0.54: one mob participant. Shared by the initial battle and mission waves
 * so a spawned wave has exactly the same fields as the opening pack.
 */
let cachedDefaultPerks: Perk[] | null = null;

function defaultPerks(): Perk[] {
  if (!cachedDefaultPerks) {
    cachedDefaultPerks = loadGameData(path.resolve('data')).perks.perks;
  }
  return cachedDefaultPerks;
}

/** v0.99: enemy resistances derived from family tags and level. */
function mobResistances(mob: Mob): { energy: number; radiation: number } {
  const level = Math.max(1, mob.level);
  if (mob.tags.includes('robot')) {
    return {
      energy: Math.round(level * 2.5),
      radiation: Math.min(80, Math.round(30 + level * 2)),
    };
  }
  if (mob.tags.includes('spore')) {
    return {
      energy: Math.round(level * 1.2),
      radiation: Math.min(80, Math.round(15 + level * 1.5)),
    };
  }
  return {
    energy: Math.round(level * 0.8),
    radiation: Math.min(80, Math.round(level)),
  };
}

export function buildMobParticipant(
  mob: Mob,
  id: string,
  hex: HexCoord,
  options: {
    golden?: boolean;
    elite?: boolean;
    mine?: { depth: number; config: DungeonMineConfig };
    goldenConfig?: ReturnType<typeof spawnConfigGolden>;
  } = {},
): Participant {
  const scaled = options.mine
    ? scaleMobForMine(mob, options.mine.depth, options.mine.config)
    : mob;
  const effective =
    options.golden && options.goldenConfig
      ? applyGolden(scaled, true, options.goldenConfig)
      : applyElite(scaled, options.elite === true);
  const resist = mobResistances(effective);
  // v1.04: faction patrols wear their faction's armor family. The armor
  // class follows the scaled patrol level (light < 6, medium < 12, heavy 12+).
  const patrolFaction = /^(soviet|usa|europe|china)_patrol$/.exec(effective.id)?.[1];
  const patrolSkin: { factionId?: string; armorClass?: 'light' | 'medium' | 'heavy' } =
    patrolFaction !== undefined
      ? {
          factionId: patrolFaction,
          armorClass:
            effective.level >= 12 ? 'heavy' : effective.level >= 6 ? 'medium' : 'light',
        }
      : {};
  const hpMax = mobNpcHpMax(effective);
  const apMax = mobNpcApMax(effective);
  const munitions = deriveMobMunitions({
    level: effective.level,
    tags: effective.tags,
    explicit: effective.munitions,
  });
  return {
    id,
    kind: 'mob',
    refId: effective.id,
    ...(effective.spriteId ? { spriteId: effective.spriteId } : {}),
    stats: { ...effective.stats },
    hp: hpMax,
    hpMax,
    zoneHp: initialZoneHp(hpMax),
    // v1.57: the AP pool is derived from END exactly like the player's.
    ap: apMax,
    apMax,
    hex,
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
    energyResistFlat: resist.energy,
    radiationResist: resist.radiation,
    ...(effective.tags.includes('human') ? { isHuman: true } : {}),
    ...patrolSkin,
    ...(medkitChargesFor(effective) > 0
      ? { medkitCharges: medkitChargesFor(effective) }
      : {}),
    ...(munitions ? { munitions } : {}),
    ...(options.elite && !options.golden ? { isElite: true } : {}),
    ...(options.golden ? { isGolden: true } : {}),
  };
}

function obstaclePool(locationType?: string): Array<Omit<Obstacle, 'hex'>> {
  const byType: Record<string, string[]> = {
    city: ['wall', 'crate', 'barricade', 'small_building', 'bush'],
    camp: ['barricade', 'crate', 'wall', 'bush'],
    ruins: ['wall', 'rock', 'small_building', 'crate', 'bush'],
    waste: ['rock', 'wall', 'crate', 'bush'],
    road: ['tree', 'rock', 'barricade', 'crate', 'bush'],
    mine: ['rock', 'wall', 'crate', 'barricade'],
  };
  const ids = byType[locationType ?? ''] ?? null;
  if (!ids) return OBSTACLE_TYPES;
  const picked = OBSTACLE_TYPES.filter((entry) => ids.includes(entry.type));
  return picked.length > 0 ? picked : OBSTACLE_TYPES;
}

// 3–4 random obstacles for the Arena's small training map.
function rollArenaObstacles(spawns: HexCoord[]): Obstacle[] {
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
    obstacles.push({ hex, ...cfg, image: obstacleImage(cfg.type ?? "", cfg.image) });
  }
  return obstacles;
}

// v0.21: field maps use cover clusters instead of a few lonely hexes. Each
// cluster grows from one cell, never touches a spawn and is validated so the
// player can still reach every mob.
function rollFieldObstacles(
  spawns: HexCoord[],
  width: number,
  height: number,
  locationType?: string,
): Obstacle[] {
  const pool = obstaclePool(locationType);
  const protectedHexes = new Set(
    spawns.flatMap((spawn) => [
      hexKey(spawn),
      ...hexNeighbors(spawn).map(hexKey),
    ]),
  );
  const used = new Set<string>();
  const clusters: Obstacle[][] = [];
  const targetClusters = 12 + Math.floor(Math.random() * 7);
  let guard = 0;

  while (clusters.length < targetClusters && guard < 400) {
    guard += 1;
    const center: HexCoord = {
      q: 1 + Math.floor(Math.random() * (width - 2)),
      r: 1 + Math.floor(Math.random() * (height - 2)),
    };
    if (protectedHexes.has(hexKey(center)) || used.has(hexKey(center))) continue;
    const size = 2 + Math.floor(Math.random() * 4);
    const cells: HexCoord[] = [];
    const frontier: HexCoord[] = [center];
    while (cells.length < size && frontier.length > 0) {
      const index = Math.floor(Math.random() * frontier.length);
      const hex = frontier.splice(index, 1)[0];
      const key = hexKey(hex);
      if (
        hex.q < 0 ||
        hex.r < 0 ||
        hex.q >= width ||
        hex.r >= height ||
        protectedHexes.has(key) ||
        used.has(key)
      ) {
        continue;
      }
      used.add(key);
      cells.push(hex);
      for (const neighbor of hexNeighbors(hex)) {
        if (!used.has(hexKey(neighbor)) && Math.random() < 0.7) {
          frontier.push(neighbor);
        }
      }
    }
    if (cells.length === 0) continue;
    // v1.97.1: one archetype per cluster — a crate pile, a wall line, a rock
    // fall. A single random type per cell read as noise; a coherent cluster
    // reads as a scene (the player asked for piles/barricades, not confetti).
    const archetype = pool[Math.floor(Math.random() * pool.length)];
    // One sprite per cluster, not per cell: a mixed pile still reads as noise.
    // (v1.97.4 rotate/scale composition reverted: rotation flattened the
    // isometric wall/fence sprites onto the ground.)
    const clusterImage = obstacleImage(archetype.type ?? "", archetype.image);
    clusters.push(
      cells.map((hex) => ({
        hex,
        ...archetype,
        image: clusterImage,
      })),
    );
  }

  const reachable = (list: Obstacle[]): boolean => {
    const blocked = new Set(
      list.filter((entry) => entry.blocksMove).map((entry) => hexKey(entry.hex)),
    );
    const seen = new Set<string>([hexKey(spawns[0])]);
    const queue: HexCoord[] = [spawns[0]];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const neighbor of hexNeighbors(current)) {
        const key = hexKey(neighbor);
        if (
          neighbor.q < 0 ||
          neighbor.r < 0 ||
          neighbor.q >= width ||
          neighbor.r >= height ||
          seen.has(key) ||
          blocked.has(key)
        ) {
          continue;
        }
        seen.add(key);
        queue.push(neighbor);
      }
    }
    return spawns.every((spawn) => seen.has(hexKey(spawn)));
  };

  // Removing the newest cluster preserves the older layout and is enough in
  // practice; the guard stops a pathological loop.
  guard = 0;
  while (!reachable(clusters.flat()) && clusters.length > 0 && guard < 50) {
    clusters.pop();
    guard += 1;
  }
  return clusters.flat();
}

function rollObstacles(
  spawns: HexCoord[],
  mapSize: { width: number; height: number } = ARENA_MAP_SIZE,
  locationType?: string,
): Obstacle[] {
  if (mapSize.width <= ARENA_MAP_SIZE.width) return rollArenaObstacles(spawns);
  return rollFieldObstacles(spawns, mapSize.width, mapSize.height, locationType);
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
  ammoChoiceId?: string;
  ammoPools: Record<string, number>;
  ammoPoolsByItem: Record<string, number>;
  ammoChoices: Array<{
    itemId: string;
    nameKey: string;
    ammoType: string;
    rounds: number;
    damageBonus: number;
    penBonus: number;
  }>;
  ammoStart: Array<{ inventoryId: number; itemId: string; rounds: number }>;
  armorQuality: Partial<Record<'head' | 'torso' | 'arms' | 'legs', ItemQuality>>;
  // v0.40: summed effective armor per zone and every row that contributed.
  armorValue: Record<'head' | 'torso' | 'arms' | 'legs', number>;
  energyArmorValue: Record<'head' | 'torso' | 'arms' | 'legs', number>;
  radiationResist: number;
  plateRadiationByZone: Record<'head' | 'torso' | 'arms' | 'legs', number>;
  platePoisonResist: number;
  armorInventoryIdsByZone: Record<'head' | 'torso' | 'arms' | 'legs', number[]>;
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
    damage: row.upgradeDamage,
  };
}

function playerEquipment(
  db: Database.Database,
  items: Item[],
  config: BattleConfig,
): PlayerEquipmentState {
  const equipped = getEquipped(db);
  const bySlot = new Map(equipped.map((e) => [e.slot, e]));
  const itemById = new Map(items.map((item) => [item.id, item]));
  const weaponRow = bySlot.get('weapon');
  const weapon = weaponRow ? itemById.get(weaponRow.itemId) : undefined;
  const weaponCondition = weaponRow ? rowCondition(weaponRow, weapon) : undefined;

  // v0.40: layers add up. A coat over a vest is 11 + 14 = 25 on the torso, not
  // the 14 the old "best piece" model showed; the doll and the engine now sum
  // the same effective values. `armorBest` stays for wear and the slot icons.
  const armorEntries = equipped.filter((entry) => entry.slot !== 'weapon');
  const armorBest = new Map<string, { entry: EquippedEntry; item: Item; value: number }>();
  const armorValue = { head: 0, torso: 0, arms: 0, legs: 0 };
  const energyArmorValue = { head: 0, torso: 0, arms: 0, legs: 0 };
  const plateRadiationByZone = { head: 0, torso: 0, arms: 0, legs: 0 };
  let platePoisonResist = 0;
  let radiationResist = 0;
  const armorInventoryIdsByZone = { head: [] as number[], torso: [] as number[], arms: [] as number[], legs: [] as number[] };
  for (const entry of armorEntries) {
    const item = itemById.get(entry.itemId);
    if (!item || item.type !== 'armor') continue;
    const armor = qualityArmor(item.armor, entry.quality);
    const energyArmor = qualityArmor(item.energyArmor ?? item.armor, entry.quality);
    const condition = rowCondition(entry, item);
    radiationResist += armorRadiationProtection(item, entry.quality);
    const plateBonus = armorPlateBonuses(armorPlatesFromCondition(condition));
    platePoisonResist += plateBonus.poisonResist;
    for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
      const value = armor[zone];
      if (value > 0) {
        const current = armorBest.get(zone);
        if (value > (current?.value ?? -1)) {
          armorBest.set(zone, { entry, item, value });
        }
        armorInventoryIdsByZone[zone].push(entry.inventoryId);
      }
      armorValue[zone] +=
        armorConditionValue(
          item,
          zone,
          condition,
          config.itemCondition,
          entry.quality,
          'physical',
        ) + plateBonus.physical[zone];
      const energyValue = energyArmor[zone];
      if (energyValue > 0) {
        energyArmorValue[zone] += armorConditionValue(
          item,
          zone,
          condition,
          config.itemCondition,
          entry.quality,
          'energy',
        );
      }
      energyArmorValue[zone] += plateBonus.energy[zone];
      plateRadiationByZone[zone] += plateBonus.radiation[zone];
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
  let ammoChoiceId: string | undefined;
  const ammoPools: Record<string, number> = {};
  const ammoPoolsByItem: Record<string, number> = {};
  const ammoStart: Array<{ inventoryId: number; itemId: string; rounds: number }> = [];
  const inventoryRows = getInventory(db);
  for (const row of inventoryRows) {
    const ammo = itemById.get(row.itemId);
    if (!ammo || ammo.type !== 'ammo') continue;
    const rounds = ammoRoundCount(row, ammo.charges);
    if (rounds <= 0) continue;
    ammoPools[ammo.ammoType] = (ammoPools[ammo.ammoType] ?? 0) + rounds;
    ammoPoolsByItem[ammo.id] = (ammoPoolsByItem[ammo.id] ?? 0) + rounds;
    ammoStart.push({ inventoryId: row.id, itemId: row.itemId, rounds });
  }
  let ammoChoices: Array<{
    itemId: string;
    nameKey: string;
    ammoType: string;
    rounds: number;
    damageBonus: number;
    penBonus: number;
  }> = [];
  if (weapon?.type === 'weapon' && weapon.charges !== undefined && weapon.ammoType) {
    // v0.21: each ammo item keeps its own pool, so AP rounds are not silently
    // spent when the player fires ordinary medium rounds.
    const byItem = new Map<string, { item: Extract<Item, { type: 'ammo' }>; rounds: number }>();
    for (const projectile of items) {
      if (projectile.type !== 'ammo' || projectile.ammoType !== weapon.ammoType) continue;
      const rounds = ammoPoolsByItem[projectile.id] ?? 0;
      if (rounds <= 0) continue;
      byItem.set(projectile.id, { item: projectile, rounds });
    }
    ammoChoices = [...byItem.values()]
      .map(({ item, rounds }) => ({
        itemId: item.id,
        nameKey: item.nameKey,
        ammoType: item.ammoType ?? weapon.ammoType!,
        rounds,
        damageBonus: item.damageBonus ?? 0,
        penBonus: item.penBonus ?? 0,
      }))
      .sort(
        (a, b) =>
          b.damageBonus + b.penBonus - (a.damageBonus + a.penBonus) ||
          b.rounds - a.rounds ||
          a.itemId.localeCompare(b.itemId),
      );
    const chosen = ammoChoices[0];
    if (chosen) {
      ammoChoiceId = chosen.itemId;
      const total = chosen.rounds;
      const capacity = weapon.charges + (weaponCondition?.magazine ?? 0);
      weaponCharges = Math.min(capacity, total);
      ammoReserve = total - weaponCharges;
      ammoTotal = total;
      ammoBonus = chosen.damageBonus;
      ammoPenBonus = chosen.penBonus;
    }
  }

  return {
    equipment: {
      weaponId: weaponRow?.itemId ?? null,
      armor: {
        head: armorRows.head?.itemId ?? null,
        torso: armorRows.torso?.itemId ?? null,
        arms: armorRows.arms?.itemId ?? null,
        legs: armorRows.legs?.itemId ?? null,
      },
      weaponInventoryId: weaponRow?.inventoryId ?? null,
      armorInventoryIds,
      armorValue,
      energyArmorValue,
      armorInventoryIdsByZone,
    },
    weaponCondition,
    armorCondition,
    ammoTotal,
    weaponCharges,
    ammoReserve,
    ammoBonus,
    ammoPenBonus,
    ammoChoiceId,
    ammoPools,
    ammoPoolsByItem,
    ammoChoices,
    ammoStart,
    armorQuality,
    armorValue,
    energyArmorValue,
    radiationResist: Math.min(100, Math.round(radiationResist)),
    plateRadiationByZone,
    platePoisonResist,
    armorInventoryIdsByZone,
  };
}

export interface PlayerParticipantOptions {
  id: string;
  side: 'player' | 'enemy';
  hex: HexCoord;
  initiativeBonusFlat?: number;
  carryCapacityMult?: number;
  // v0.37-fix: this character's own perk + profession flat armor.
  armorBonusFlat?: number;
  // v0.40: the resolved battle config, needed to value armor condition.
  config?: BattleConfig;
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
  const equippedState = playerEquipment(
    db,
    items,
    options.config ?? loadGameData(path.resolve('data')).battleConfig,
  );
  const equipment = equippedState.equipment;
  // v0.6: a completed set adds small stat bonuses. END is special because it
  // raises HP/AP: apply the delta on top of the persisted perk/profession max.
  // v0.9: partial sets add flat HP/AP and dodge on top of that.
  const statsView = getCharacterStatsView(db, character, {
    items: { items },
    armorSets,
  });
  const { setBonuses, foodBuff, stats } = statsView;
  const hpDelta = calcHpMax(stats.end) - calcHpMax(character.end);
  const apDelta = calcApMax(stats.end) - calcApMax(character.end);
  const hpMax = character.hp_max + hpDelta + setBonuses.hpFlat + foodBuff.hpFlat;
  const hpCurrent = Math.min(
    character.hp_current + Math.max(0, hpDelta + setBonuses.hpFlat + foodBuff.hpFlat),
    hpMax,
  );
  const itemById = new Map(items.map((item) => [item.id, item]));
  const usedWeight = inventoryWeight(getInventory(db), itemById);
  const backpack = getBackpackBonus(db, items);
  const maxWeight = carryCapacity(
    stats.str,
    options.carryCapacityMult ?? 1,
    backpack?.capacityKg ?? 0,
  );
  const loadPenalty = loadApPenalty(
    usedWeight,
    maxWeight,
    backpack?.loadReduction ?? 0,
  );
  const apMax = Math.max(
    1,
    character.ap_max +
      apDelta +
      setBonuses.apFlat +
      foodBuff.apFlat +
      (options.initiativeBonusFlat ?? 0) -
      loadPenalty,
  );
  // v0.5: the magazine starts loaded from the real ammo pool, not for free.
  const weaponCharges = equippedState.weaponCharges;
  const radiationPerk = getPerkBonuses(
    getCharacterPerks(db, character.id),
    defaultPerks(),
  ).radiationResist;
  const baseRadiation = equippedState.radiationResist + radiationPerk;
  const plateRadiationTotal =
    equippedState.plateRadiationByZone.head +
    equippedState.plateRadiationByZone.torso +
    equippedState.plateRadiationByZone.arms +
    equippedState.plateRadiationByZone.legs;
  const hasZoneRadiationPlates = plateRadiationTotal > 0;
  const radiationResistByZone = hasZoneRadiationPlates
    ? {
        head: Math.min(100, Math.round(baseRadiation + equippedState.plateRadiationByZone.head)),
        torso: Math.min(100, Math.round(baseRadiation + equippedState.plateRadiationByZone.torso)),
        arms: Math.min(100, Math.round(baseRadiation + equippedState.plateRadiationByZone.arms)),
        legs: Math.min(100, Math.round(baseRadiation + equippedState.plateRadiationByZone.legs)),
      }
    : undefined;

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
    radiationResist: Math.min(100, Math.round(baseRadiation + plateRadiationTotal)),
    ...(radiationResistByZone ? { radiationResistByZone } : {}),
    setPoisonResist:
      setBonuses.poisonResist + equippedState.platePoisonResist || undefined,
    setDodgeFlat: setBonuses.dodgeFlat || undefined,
    armorBonusFlat: options.armorBonusFlat || undefined,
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
    ammoChoiceId: equippedState.ammoChoiceId,
    ammoPools: equippedState.ammoPools,
    ammoPoolsByItem: equippedState.ammoPoolsByItem,
    ammoChoices: equippedState.ammoChoices,
    ammoStart: equippedState.ammoStart,
    weaponCondition: equippedState.weaponCondition,
    armorCondition: equippedState.armorCondition,
    weaponShots: 0,
    weaponHits: 0,
    armorHits: { head: 0, torso: 0, arms: 0, legs: 0 },
    psi: Math.min(character.psi_current, psiMaxFor(character, setBonuses.psiMaxFlat)),
    psiMax: psiMaxFor(character, setBonuses.psiMaxFlat),
    abilityCooldowns: {},
    effects: [],
    characterName: character.name,
    level: character.level,
    gender: character.gender === 'female' ? 'female' : 'male',
    side: options.side,
    turnDone: false,
  };
}

/**
 * v0.21: a friendly NPC uses the same combat shape as a mob but fights on the
 * player side. The engine runs its turn automatically during `enemy_turn`.
 */
function buildAllyParticipant(
  mob: Mob,
  id: string,
  hex: HexCoord,
): Participant {
  const resist = mobResistances(mob);
  const hpMax = mobNpcHpMax(mob);
  const apMax = mobNpcApMax(mob);
  const munitions = deriveMobMunitions({
    level: mob.level,
    tags: mob.tags,
    explicit: mob.munitions,
  });
  return {
    id,
    kind: 'mob',
    side: 'player',
    refId: mob.id,
    ...(mob.spriteId ? { spriteId: mob.spriteId } : {}),
    stats: { ...mob.stats },
    hp: hpMax,
    hpMax,
    zoneHp: initialZoneHp(hpMax),
    ap: apMax,
    apMax,
    hex: { ...hex },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: mob.equipment?.weaponId ?? null,
      armor: mob.equipment?.armor ?? {
        head: null,
        torso: null,
        arms: null,
        legs: null,
      },
    },
    effects: [],
    mobLevel: mob.level,
    mobNameKey: mob.nameKey,
    energyResistFlat: resist.energy,
    radiationResist: resist.radiation,
    ...(munitions ? { munitions } : {}),
    ...(mob.tags.includes('human') ? { isHuman: true, gender: 'male' as const } : {}),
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
  // v0.21: field maps are wider than the Arena. buildBattleState keeps the old
  // 16×8 default so direct callers/tests are unchanged; startBattle passes the
  // field size for everything except the Arena.
  mapSize: { width: number; height: number } = ARENA_MAP_SIZE,
  // v0.21: friendly NPCs appended after the map size so old positional callers
  // keep working. They are placed next to the player and are not loot targets.
  allies: Mob[] = [],
  // v0.37-fix: the host character's perk + profession flat armor, stored on the
  // participant so the engine defends the right character.
  playerArmorBonusFlat = 0,
  // v1.98: weapon mastery perk AP discount keyed by weapon category. Applied
  // to the state apCosts copy so the client displays the same costs the
  // engine charges (the engine applies the same discount via playerBonuses).
  weaponApDiscount?: Record<string, number>,
): BattleState {
  const mobSpawns =
    mapSize.width > ARENA_MAP_SIZE.width
      ? FIELD_MOB_SPAWNS.slice(0, mobs.length)
      : MOB_SPAWNS.slice(0, mobs.length);
  const playerSpawn =
    mapSize.width > ARENA_MAP_SIZE.width ? FIELD_PLAYER_SPAWN : PLAYER_SPAWN;
  const allySpawns = (mapSize.width > ARENA_MAP_SIZE.width
    ? FIELD_ALLY_SPAWNS
    : [ARENA_ALLY_SPAWN]
  ).slice(0, allies.length);
  const spawns = [playerSpawn, ...allySpawns, ...mobSpawns];
  const now = new Date().toISOString();
  const battleLocationId = locationIdOverride ?? character.location_id;
  const location = world.locations.find((l) => l.id === battleLocationId);
  // v0.4: golden wins over elite if both flags somehow arrive from a caller.
  // The config is resolved once: loadGameData() reads every data file.
  const effectiveConfig = battleConfig ?? loadGameData(path.resolve('data')).battleConfig;
  const player = buildPlayerParticipant(db, character, items, {
    id: 'player',
    side: 'player',
    hex: playerSpawn,
    initiativeBonusFlat,
    carryCapacityMult,
    armorBonusFlat: playerArmorBonusFlat,
    config: effectiveConfig,
  }, armorSets);
  const allyParticipants: Participant[] = allies.map((mob, i) =>
    buildAllyParticipant(mob, `ally_${i + 1}`, allySpawns[i]),
  );
  const goldenCfg = spawnConfigGolden(effectiveConfig.spawn);
  const isGoldenFinal = mobs.map((_, i) => isGolden[i] === true);
  const isEliteFinal = mobs.map((_, i) => isElite[i] === true && !isGoldenFinal[i]);

  const mobParticipants: Participant[] = mobs.map((mob, i) =>
    buildMobParticipant(mob, `mob_${i + 1}`, mobSpawns[i], {
      golden: isGoldenFinal[i],
      elite: isEliteFinal[i],
      mine,
      goldenConfig: goldenCfg,
    }),
  );

  // Stage 10a: the healing cap now comes from battle.json (1.2× by default).
  const healConfig = effectiveConfig.healLimit;
  const healMax = Math.floor(character.hp_max * healConfig.startMult);
  // v1.03: lobby PvP battles start with no mobs; the host fights other players.
  const target = mobs.length > 0 ? t(mobs[0].nameKey, lang) : t('battle.pvp_target', lang);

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
    map: {
      width: mapSize.width,
      height: mapSize.height,
      obstacles: rollObstacles(spawns, mapSize, location?.type),
    },
    participants: [player, ...allyParticipants, ...mobParticipants],
    turnOrder: ['player', ...allyParticipants.map((m) => m.id), ...mobParticipants.map((m) => m.id)],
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
    apCosts: applyWeaponApDiscount(effectiveConfig.apCosts, weaponApDiscount),
    healLimit: {
      current: healMax,
      max: healMax,
      regenPerRound: Math.floor(character.hp_max * healConfig.regenPerRoundMult),
    },
    createdAt: now,
    updatedAt: now,
  };
}
