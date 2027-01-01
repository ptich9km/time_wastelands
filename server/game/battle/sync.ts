// Stage 6a: persist the consequences of a finished battle (HP, XP, level,
// ammo, loot and defeat penalty). The battle session stores a sync timestamp
// and its rewards so a repeated call cannot award them twice.

import type Database from 'better-sqlite3';
import type { Character } from '../entities/character';
import type { Item } from '../../schemas/items';
import type { Mob } from '../../schemas/mobs';
import type { WorldFile } from '../../schemas/world';
import type { BattleConfig, SpawnGoldenConfig } from '../../schemas/battle_config';
import { DEFAULT_SPAWN_GOLDEN, spawnConfigGolden } from '../../schemas/battle_config';
import type { LevelTable } from '../../schemas/level_table';
import type { Perk } from '../../schemas/perks';
import type { Profession } from '../../schemas/professions';
import type { Quest } from '../../schemas/quests';
import type { Contract } from '../../schemas/contracts';
import type { Lang } from '../../i18n';
import { t } from '../../i18n';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import {
  addItem,
  getInventory,
  setItemCondition,
} from '../../db/inventory-repo';
import { settleAmmoAfterBattle } from './ammo-settlement';
import { canFitEntries, filterEntriesWithReserved } from '../items/capacity';
import { getSyncStatus, markSynced } from '../../db/battle-repo';
import { contextCharacterId, runWithCharacter } from '../../db/context';
import { applyGarrisonDefeat, applyGarrisonVictory } from '../world/garrison';
import { advanceSiegeRoom, finishSiegeRun } from '../../db/siege-repo';
import { recordCapture } from '../world/territory';
import {
  advanceExpeditionRun,
  failExpeditionRun,
} from '../../db/expedition-repo';
import { applyLevelUp, xpToNextLevel } from './formulas';
import { battleVictoryXp } from './engine';
import { getCharacterPerkBonuses, type PerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';
import { incrementSkill } from '../entities/skills';
import { onKill } from '../entities/quest';
import { onContractKill } from '../economy/contracts';
import { claimCaravan } from '../economy/caravans';
import { recordFactionAttack } from '../entities/faction';
import { markBlockadeCleared } from '../world/blockades';
import {
  completeDungeon,
  exitDungeon,
  getActiveRun,
  getDungeon,
  markDungeonBossKilled,
  markDungeonRoomCleared,
} from '../entities/dungeon';
import { clearMineBoss, getMineBoss } from '../../db/mine-boss-repo';
import { addFeedEvent } from '../../db/feed-repo';
import { getAgent, saveAgent } from '../../db/agent-repo';
import { recordBattleStats } from '../../db/player-stats-repo';
import type { Dungeon } from '../../schemas/dungeons';
import type { Mission } from '../../schemas/missions';
import type { MilitaryRank } from '../../schemas/military-ranks';
import {
  completeMission,
  failMissionRun,
  getMission,
  getMissionRunById,
  type MissionProgression,
} from '../entities/mission';
import { syncMilitaryRanks } from '../entities/military';
import { sideOf, type BattleState, type BattleLogEntry, type Participant } from './state';
import type { ArmorSet } from '../../schemas/armor-sets';
import { rollQuality, type ItemQuality } from '../items/quality';
import { isUniqueItem } from '../items/unique';
import {
  RESOURCE_IDS,
  applyResourcePity,
  emptyResourceStreaks,
  rollResourceDrops,
  type ResourceStreaks,
} from './resources';
import { rollFoodDrops } from './food-loot';
import { markAgentOutlaw, recordPlayerMurders } from '../entities/outlaw';
import { addHostHeat } from '../world/agent-heat';
import { recordMetricEvent } from '../world/agent-metrics';
import { resolveBountyKilled } from '../world/agent-bounty';
import {
  getHomeCityId,
  recordCityCrimeDefense,
  recordCityHostileAction,
  recordCityResourceLoss,
} from '../world/city-prosperity';

// v1.99.2: death respawns the player in the settled home city (Settle Here),
// falling back to the world start city. Cities are safe zones by invariant.
function deathRespawnLocation(db: Database.Database, characterId: number, world: WorldFile): string {
  return getHomeCityId(db, characterId) ?? world.startLocationId;
}

// Re-exported for callers that only need the type.
export interface LootReward {
  itemId: string;
  qty: number;
  quality?: ItemQuality;
}

export interface BattleRewards {
  xp: number;
  loot: LootReward[];
  levelUp: boolean;
  /** v0.55: operation tokens paid for a completed mission. */
  tokens?: number;
  newLevel?: number;
  moneyLost?: number;
  /** v1.89: the whole backpack lost on defeat (unequipped rows). */
  lostBag?: LootReward[];
  /** v1.89: true when the equipped weapon was lost on the 10% death roll. */
  weaponLost?: boolean;
  /** Loot that did not fit the cells. Never silently deleted. */
  overflow?: LootReward[];
}

export interface SyncAfterBattleResult {
  character: Character;
  /** Rewards for the character that initiated the sync (host in old calls). */
  rewards: BattleRewards;
  /** v0.6-LAN: one reward block per player participant, keyed by character id. */
  rewardsByCharacterId: Record<string, BattleRewards>;
  logEntries: BattleLogEntry[];
}

/** Persisted reward envelope; old saves stored a single BattleRewards object. */
export interface StoredBattleRewards {
  hostCharacterId: number;
  byCharacterId: Record<string, BattleRewards>;
}

export interface SyncAfterBattleParams {
  db: Database.Database;
  state: BattleState;
  items: Item[];
  mobs: Mob[];
  config: BattleConfig;
  levelTable: LevelTable;
  world: WorldFile;
  lang: Lang;
  rng?: () => number;
  // v0.2-B1a: perk definitions for the XP multiplier (optional for old callers).
  perks?: Perk[];
  // v0.2-B2a: profession definitions for loot and flat HP/AP on level up.
  professions?: Profession[];
  // v0.2-C1a: quest definitions for the kill/fetch progress hooks.
  quests?: Quest[];
  // v0.2-C2b-fix: dungeon catalog for the room auto-advance after a win.
  dungeons?: Dungeon[];
  // v0.6: mission catalog for the operation room advance / completion.
  missions?: Mission[];
  // v0.6: enlistment-office rank ladder for automatic rank perks.
  militaryRanks?: MilitaryRank[];
  // v0.6-LAN3: repeatable contract definitions for kill progress.
  contracts?: Contract[];
  // v0.6: armor-set catalog for boss/golden quality drops.
  armorSets?: ArmorSet[];
}

function emptyRewards(): BattleRewards {
  return { xp: 0, loot: [], levelUp: false };
}

/**
 * v0.23: adds only the loot that still fits the character's cells. Anything
 * else is returned as overflow so the result panel can say what was left on
 * the battlefield instead of pretending it was collected.
 */
function grantLoot(
  db: Database.Database,
  loot: LootReward[],
  items: Item[],
  quests: Quest[],
): { granted: LootReward[]; overflow: LootReward[] } {
  const granted: LootReward[] = [];
  const overflow: LootReward[] = [];
  const defs = new Map(items.map((item) => [item.id, item]));
  for (const reward of loot) {
    if (reward.qty <= 0) continue;
    const rewardItem = defs.get(reward.itemId);
    const unique = isUniqueItem(rewardItem);
    // Equipment is one physical item per row. collectLoot aggregates equal
    // itemIds across several defeated mobs, so split a unique stack here and
    // check capacity for every copy instead of inserting qty > 1 in one row.
    const units = unique
      ? Array.from({ length: reward.qty }, () => ({ ...reward, qty: 1 }))
      : [reward];
    for (const unit of units) {
      const fit = canFitEntries(
        db,
        [{ itemId: unit.itemId, qty: unit.qty, quality: unit.quality }],
        items,
      );
      if (!fit.ok) {
        overflow.push(unit);
        continue;
      }
      addItem(
        db,
        unit.itemId,
        unit.qty,
        null,
        quests,
        unique,
        unit.quality ?? 'common',
      );
      granted.push(unit);
    }
  }
  return { granted, overflow };
}

/**
 * A `fled` battle can come from the player leaving, the host abandoning the
 * session, or an old saved state. Only player-initiated flee/abandon aborts an
 * enlistment-office run; a mob that runs away is simply removed from the battle
 * (v0.21) and never sets the battle status itself.
 */
function playerInitiatedFlee(state: BattleState): boolean {
  return state.log.some(
    (entry) =>
      entry.type === 'flee' &&
      (entry.actor === 'system' || entry.actor.startsWith('player')),
  );
}

/** Applies accumulated wear counters to the player's inventory rows. */
function applyWear(
  db: Database.Database,
  player: BattleState['participants'][number] | undefined,
  items: Item[],
  config: BattleConfig,
  rng: () => number,
): void {
  if (!player) return;
  const cfg = config.itemCondition;
  const weaponRowId = player.equipment.weaponInventoryId;
  if (weaponRowId && player.weaponCondition) {
    const weapon = player.equipment.weaponId
      ? items.find((item) => item.id === player.equipment.weaponId)
      : undefined;
    let wear = 0;
    if (weapon?.type === 'weapon' && weapon.weaponCategory === 'melee') {
      wear = (player.weaponHits ?? 0) * cfg.meleeWearPerHit;
    } else {
      for (let i = 0; i < (player.weaponShots ?? 0); i++) {
        if (rng() < cfg.shotWearChance) wear += 1;
      }
    }
    const current = Math.max(0, player.weaponCondition.current - wear);
    setItemCondition(db, weaponRowId, current, player.weaponCondition.max);
  }
  for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
    const hits = player.armorHits?.[zone] ?? 0;
    if (hits <= 0) continue;
    // v0.40: every layer that covered the zone wears, not just the top piece.
    // Each row keeps its own max durability (the top piece's max is not shared).
    const ids = player.equipment.armorInventoryIdsByZone?.[zone] ??
      (player.equipment.armorInventoryIds?.[zone]
        ? [player.equipment.armorInventoryIds[zone]!]
        : []);
    for (const id of ids) {
      const row = getInventory(db).find((entry) => entry.id === id);
      if (!row) continue;
      const item = items.find((entry) => entry.id === row.itemId);
      const max = row.durabilityMax ?? (item?.type === 'armor' ? item.durability : undefined);
      if (max === undefined) continue;
      const current = Math.max(0, (row.durability ?? max) - hits * cfg.armorWearPerHit);
      setItemCondition(db, id, current, max);
    }
  }
}

function rollLootQty(entry: { qty?: [number, number] }, rng: () => number): number {
  const [min, max] = entry.qty ?? [1, 1];
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * v0.6: Skillfull digger only boosts resource rolls in mine locations.
 */
function resourceDropMultiplier(
  world: WorldFile,
  locationId: string,
  bonuses: PerkBonuses,
): number {
  const type = world.locations.find((location) => location.id === locationId)?.type;
  return type === 'mine' ? bonuses.mineResourceMult : 1;
}

/**
 * v1.89: on defeat the player loses 100% of the backpack (every unequipped
 * inventory row). Equipped body slots stay in the save; the equipped weapon is
 * additionally lost on a 10% roll. Replaces the old 25% resource loss.
 */
export const PLAYER_WEAPON_LOSS_CHANCE = 0.1;

interface DeathDropResult {
  lost: LootReward[];
  lostValue: number;
  weaponLost: boolean;
}

function dropBagOnDeath(
  db: Database.Database,
  characterId: number,
  participant: Participant | undefined,
  items: Item[],
  rng: () => number,
): DeathDropResult {
  const priceOf = new Map(items.map((item) => [item.id, item.price ?? 0]));
  const rows = db
    .prepare(
      `SELECT id, item_id, qty FROM inventory
       WHERE character_id = ? AND equipped_slot IS NULL`,
    )
    .all(characterId) as Array<{ id: number; item_id: string; qty: number }>;
  const delRow = db.prepare('DELETE FROM inventory WHERE id = ?');
  const lost: LootReward[] = [];
  let lostValue = 0;
  for (const row of rows) {
    delRow.run(row.id);
    lost.push({ itemId: row.item_id, qty: row.qty });
    lostValue += row.qty * (priceOf.get(row.item_id) ?? 0);
  }
  let weaponLost = false;
  const weaponRowId = participant?.equipment.weaponInventoryId;
  if (weaponRowId && rng() < PLAYER_WEAPON_LOSS_CHANCE) {
    const res = db
      .prepare(
        'DELETE FROM inventory WHERE id = ? AND character_id = ? AND equipped_slot IS NOT NULL',
      )
      .run(weaponRowId, characterId);
    weaponLost = res.changes > 0;
    if (weaponLost) {
      const weapon = items.find((item) => item.id === participant?.equipment.weaponId);
      if (weapon) lostValue += weapon.price ?? 0;
    }
  }
  return { lost, lostValue, weaponLost };
}

function loadResourceStreaks(db: Database.Database, characterId: number): ResourceStreaks {
  const streaks = emptyResourceStreaks();
  const stmt = db.prepare('SELECT value FROM meta WHERE key = ?');
  for (const itemId of RESOURCE_IDS) {
    const row = stmt.get(`resource_dry:${characterId}:${itemId}`) as
      | { value: string }
      | undefined;
    const value = row ? Number(row.value) : 0;
    streaks[itemId] = Number.isFinite(value) ? Math.max(0, value) : 0;
  }
  return streaks;
}

function saveResourceStreaks(
  db: Database.Database,
  characterId: number,
  streaks: ResourceStreaks,
): void {
  const stmt = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
  for (const itemId of RESOURCE_IDS) {
    stmt.run(`resource_dry:${characterId}:${itemId}`, String(streaks[itemId]));
  }
}

// v1.99.6: the elite-zone bonus drop entry (radium) from battle.json spawn
// config, or undefined when the battle location is not an elite zone.
function eliteZoneDropFor(
  world: WorldFile,
  locationId: string,
  config: BattleConfig,
): { itemId: string; weight: number; qty?: [number, number] } | undefined {
  const zone = world.locations.find((l) => l.id === locationId);
  return zone?.eliteZone ? config.spawn.eliteZoneDrop : undefined;
}

export function collectLoot(
  state: BattleState,
  mobs: Mob[],
  rng: () => number,
  lootBonusMult = 1,
  golden: SpawnGoldenConfig = DEFAULT_SPAWN_GOLDEN,
  // v0.6: Skillfull digger multiplier, only above 1 in mine locations.
  resourceDropMult = 1,
  // v0.6: "Give me more" raises the units per resource drop.
  resourceQtyMult = 1,
  // v1.99.6: bonus drop rolled per defeated elite in an eliteZone location
  // (radium). Undefined outside elite zones; weight is a percent chance.
  eliteZoneDrop?: { itemId: string; weight: number; qty?: [number, number] },
): LootReward[] {
  const totals = new Map<string, number>();
  for (const participant of state.participants) {
    if (
      participant.kind !== 'mob' ||
      participant.hp > 0 ||
      sideOf(participant) !== 'enemy'
    ) continue;
    const mob = mobs.find((m) => m.id === participant.refId);
    if (!mob) continue;
    const add = (itemId: string, qty: number) => {
      totals.set(itemId, (totals.get(itemId) ?? 0) + qty);
    };
    for (const entry of mob.loot.guaranteed) {
      // v1.99.8: entries may carry a percent-of-1 chance (NPC weapon drops).
      // Undefined still means always granted.
      if (entry.chance !== undefined && rng() >= entry.chance) continue;
      add(entry.itemId, rollLootQty(entry, rng));
    }
    const isGolden = participant.isGolden === true;
    for (const rare of mob.loot.rare) {
      // Stage 7: the elite rare-loot bonus applies only to actual elites.
      // v0.4: golden mobs use their own (much larger) bonus instead.
      const bonus = isGolden
        ? golden.rareChanceBonus
        : participant.isElite === true
          ? (mob.elite?.rareChanceBonus ?? 0)
          : 0;
      const chance = Math.min(1, rare.weight / 100 + bonus);
      if (rng() < chance) add(rare.itemId, rollLootQty(rare, rng));
    }
    // v1.66: leftover NPC grenades/molotovs and rocket rounds drop from dead
    // finite-ammo NPCs. Boss infinite ammo is never added to loot.
    if (participant.munitions && participant.munitions.infinite !== true) {
      for (const [itemId, qty] of Object.entries(participant.munitions.throwables ?? {})) {
        if (qty > 0) add(itemId, qty);
      }
      if (participant.munitions.rockets > 0) {
        add('ammo_rocket', participant.munitions.rockets);
      }
    }
    // v0.4: golden-only table, rolled independently of the mob's own rares.
    if (isGolden) {
      // v0.6: golden mobs are also a guaranteed tag event. Without this the
      // 2.5x XP variant could be economically worse than a normal mob once
      // weapons/armor stopped selling at 50% of their shop price.
      add(
        'army_tag',
        rollLootQty({ qty: golden.guaranteedArmyTags }, rng),
      );
      for (const entry of golden.bonusLoot) {
        if (rng() < Math.min(1, entry.weight / 100)) {
          add(entry.itemId, rollLootQty(entry, rng));
        }
      }
    }
    // v1.99.6: elite-zone currency drop (radium) — every defeated elite rolls
    // it, so the material only enters the economy through elite zones.
    if (eliteZoneDrop && participant.isElite === true) {
      if (rng() < Math.min(1, eliteZoneDrop.weight / 100)) {
        add(eliteZoneDrop.itemId, rollLootQty(eliteZoneDrop, rng));
      }
    }
    // v0.5: common resources are rolled for every defeated mob independently
    // of its hand-authored loot table; quantity scales with level and danger.
    for (const drop of rollResourceDrops(mob, rng, {
      isElite: participant.isElite === true,
      isGolden,
      dropMultiplier: resourceDropMult,
    })) {
      add(drop.itemId, Math.max(1, Math.round(drop.qty * resourceQtyMult)));
    }
    // v0.70: ingredients and (rarely, from human NPCs) cooked dishes.
    for (const drop of rollFoodDrops(mob, rng, { isGolden })) {
      add(drop.itemId, drop.qty);
    }
  }
  // v0.2-B2a: the scavenger profession increases the amount of loot, rounded
  // per aggregated item stack.
  return [...totals].map(([itemId, qty]) => ({
    itemId,
    qty: Math.max(1, Math.round(qty * lootBonusMult)),
  }));
}

/**
 * v0.6: boss and golden NPCs can drop one new armor-set piece. Quality is
 * instance-only: the same item id can be blue, yellow or purple. A boss is a
 * mob tagged `boss_candidate`; golden wins if both flags are present.
 */
function rollArmorSetDrops(
  state: BattleState,
  mobs: Mob[],
  sets: ArmorSet[],
  rng: () => number,
  characterProfession?: string | null,
): LootReward[] {
  if (sets.length === 0) return [];
  const drops: LootReward[] = [];
  for (const participant of state.participants) {
    if (
      participant.kind !== 'mob' ||
      participant.hp > 0 ||
      sideOf(participant) !== 'enemy'
    ) continue;
    const mob = mobs.find((entry) => entry.id === participant.refId);
    if (!mob) continue;
    const isGolden = participant.isGolden === true;
    const isBoss = mob.tags.includes('boss_candidate');
    if (!isGolden && !isBoss) continue;
    // v0.28: sets live on tiers 1-8; a mob threatens the tier its character
    // level falls into (22 levels / 8 tiers), with a one-tier spread.
    const tier = Math.min(8, Math.max(1, Math.ceil(mob.level / 3)));
    const minTier = Math.max(1, tier - 1);
    const maxTier = Math.min(8, tier + 1);
    const pool = sets.filter(
      (set) =>
        set.level >= minTier &&
        set.level <= maxTier &&
        (characterProfession === undefined ||
          !set.profession ||
          set.profession === characterProfession),
    );
    if (pool.length === 0) continue;
    const set = pool[Math.floor(rng() * pool.length)] ?? pool[0];
    const itemId = set.items[Math.floor(rng() * set.items.length)] ?? set.items[0];
    drops.push({
      itemId,
      qty: 1,
      quality: rollQuality(isGolden ? 'golden' : 'boss', rng),
    });
  }
  return drops;
}

/**
 * One-use recipe scrolls. Since v0.28 every defeated enemy can drop a scroll of
 * a tier close to its own character level: bosses 30%, golden NPCs 20%, ordinary
 * mobs 3%. They are stackable items; crafting consumes one scroll.
 */
export function rollRecipeDrops(
  state: BattleState,
  mobs: Mob[],
  items: Item[],
  rng: () => number,
  characterProfession?: string | null,
): LootReward[] {
  const scrolls = items.filter(
    (item) => item.type === 'recipe'
      && !(item.tags ?? []).includes('lab')
      && !(item.tags ?? []).some((tag) => tag.startsWith('faction:'))
      && (item.requirements.level ?? 1) >= 5
      // v1.49: profession blueprints only drop for that profession.
      && (characterProfession === undefined
        ? true
        : !item.requirements.profession || item.requirements.profession === characterProfession),
  );
  if (scrolls.length === 0) return [];
  const drops: LootReward[] = [];
  for (const participant of state.participants) {
    if (
      participant.kind !== 'mob' ||
      participant.hp > 0 ||
      sideOf(participant) !== 'enemy'
    ) continue;
    const mob = mobs.find((entry) => entry.id === participant.refId);
    if (!mob) continue;
    const isGolden = participant.isGolden === true;
    const isBoss = mob.tags.includes('boss_candidate');
    // v0.28: ordinary mobs can drop a scroll too, just rarely.
    const chance = isBoss ? 0.3 : isGolden ? 0.2 : 0.03;
    if (rng() >= chance) continue;
    // Scroll requirements are character levels (the recipe gate), so the pool
    // is the scrolls within three levels of the mob, not only the old 5-8 band.
    const targetLevel = Math.min(22, Math.max(1, mob.level));
    const pool = scrolls.filter(
      (item) => Math.abs((item.requirements.level ?? 1) - targetLevel) <= 3,
    );
    if (pool.length === 0) continue;
    const entry = pool[Math.floor(rng() * pool.length)] ?? pool[0];
    drops.push({ itemId: entry.id, qty: 1 });
  }
  return drops;
}

function missionBattleRewardPlan(
  db: Database.Database,
  state: BattleState,
  missions: Mission[],
): Array<{ itemId: string; qty: number }> {
  const runId = state.context.missionRunId;
  if (runId === undefined || !state.context.missionId) return [];
  const run = getMissionRunById(db, runId);
  if (!run || run.status !== 'active') return [];
  const mission = getMission(run.missionId, missions);
  if (!mission) return [];
  if (run.currentRoom < mission.rooms.length - 1) return [];
  return mission.rewards.items.map((entry) => ({ itemId: entry.itemId, qty: entry.qty }));
}

/**
 * v0.2-C2b-fix: applies the dungeon outcome of a won room inside the sync
 * transaction — advance to the next room, or complete the run on the boss room
 * and add its guaranteed loot to the battle rewards. The run is matched by id,
 * so a battle that belongs to an already closed run advances nothing.
 */
function advanceDungeonAfterVictory(
  db: Database.Database,
  state: BattleState,
  dungeons: Dungeon[],
  rewards: BattleRewards,
  killerName: string,
  items: Item[],
): void {
  const runId = state.context.dungeonRunId;
  if (runId === undefined) return;
  const run = getActiveRun(db);
  if (!run || run.id !== runId) return;
  const dungeon = getDungeon(run.dungeonId, dungeons);
  if (!dungeon) return;

  const room = state.context.dungeonRoom ?? run.currentRoom;
  if (dungeon.kind === 'mine') {
    // Mine cells are graph nodes: victory marks the cell cleared but does not
    // move the player. A dynamically spawned boss is global to the mine, so
    // killing it removes the row for everyone and pays its configured loot
    // exactly once. The run stays active so the squad can retreat.
    if (room !== run.currentRoom) return;
    const cell = dungeon.rooms[room];
    if (!cell) return;
    const boss = getMineBoss(db, dungeon.id);
    if (boss && boss.roomIndex === room) {
      const loot = (dungeon.mine?.boss?.guaranteedLoot ?? []).map((entry) => ({
        ...entry,
      }));
      for (const entry of loot) {
        const fit = canFitEntries(db, [entry], items);
        if (!fit.ok) {
          rewards.overflow = [
            ...(rewards.overflow ?? []),
            { itemId: entry.itemId, qty: entry.qty },
          ];
          continue;
        }
        const def = items.find((item) => item.id === entry.itemId);
        addItem(db, entry.itemId, entry.qty, null, [], isUniqueItem(def));
        rewards.loot.push({ itemId: entry.itemId, qty: entry.qty });
      }
      markDungeonBossKilled(db, run, loot);
      clearMineBoss(db, dungeon.id);
      addFeedEvent(db, 'mine_boss_killed', {
        dungeonId: dungeon.id,
        dungeonNameKey: dungeon.nameKey,
        bossNameKey: dungeon.mine?.boss?.nameKey ?? null,
        killer: killerName,
      });
    }
    markDungeonRoomCleared(db, run, room);
    return;
  }

  if (room === dungeon.rooms.length - 1) {
    const done = completeDungeon(db, run, dungeon, null, items);
    if (done.ok) {
      rewards.loot.push(...done.rewards.items);
      if (done.rewards.overflow) {
        rewards.overflow = [...(rewards.overflow ?? []), ...done.rewards.overflow];
      }
    }
    return;
  }
  // The room must still be the run's current one: a stale id cannot advance.
  if (room !== run.currentRoom) return;
  db.prepare(
    `UPDATE dungeon_runs SET current_room = current_room + 1
     WHERE id = ? AND status = 'active'`,
  ).run(run.id);
}

/**
 * v0.6: a won mission room either advances the operation or pays it out on the
 * last room. Rewards are granted here (inside the battle transaction) so a
 * repeated sync cannot pay twice.
 */
function advanceMissionAfterVictory(
  db: Database.Database,
  state: BattleState,
  missions: Mission[],
  lang: Lang,
  log: (text: string) => void,
  rewards: BattleRewards,
  militaryRanks: MilitaryRank[],
  items: Item[],
  progression: MissionProgression = {},
): void {
  const runId = state.context.missionRunId;
  if (runId === undefined) return;
  const run = getMissionRunById(db, runId);
  if (!run || run.status !== 'active') return;
  const mission = getMission(run.missionId, missions);
  if (!mission) return;

  // v0.55: every mission type, assassinate included, pays out only after the
  // last room/wave is cleared. The old assassinate shortcut completed room 0
  // while the rest of the enemy pack was still alive.
  const lastRoom = run.currentRoom >= mission.rooms.length - 1;
  if (!lastRoom) {
    db.prepare(
      `UPDATE mission_runs SET current_room = current_room + 1
       WHERE id = ? AND status = 'active'`,
    ).run(run.id);
    log(
      t('battle.log.mission_room_cleared', lang, {
        room: run.currentRoom + 1,
        total: mission.rooms.length,
      }),
    );
    return;
  }

  const rank = syncMilitaryRanks(db, militaryRanks).rank?.rank ?? 0;
  const done = completeMission(db, mission, run, rank, items, progression);
  if (!done.ok) return;
  log(
    t('battle.log.mission_complete', lang, {
      name: t(mission.nameKey, lang),
      money: done.rewards.money,
      xp: done.rewards.xp,
    }),
  );
  if (done.rewards.xp > 0) {
    rewards.xp = (rewards.xp ?? 0) + done.rewards.xp;
  }
  if (done.rewards.perkPoints > 0) {
    log(t('battle.log.mission_perk', lang, { points: done.rewards.perkPoints }));
  }
  if (done.rewards.tokens > 0) {
    log(t('battle.log.mission_tokens', lang, { tokens: done.rewards.tokens }));
    rewards.tokens = (rewards.tokens ?? 0) + done.rewards.tokens;
  }
  for (const change of done.rewards.reputationChanges) {
    if (change.amount === 0) continue;
    log(
      t('battle.log.mission_reputation', lang, {
        faction: t(`faction.${change.factionId}.name`, lang),
        value: change.amount > 0 ? `+${change.amount}` : String(change.amount),
      }),
    );
  }
  for (const entry of done.rewards.items) {
    rewards.loot.push({ itemId: entry.itemId, qty: entry.qty });
  }
  if (done.rewards.overflow) {
    rewards.overflow = [...(rewards.overflow ?? []), ...done.rewards.overflow];
  }
}

/**
 * Applies the battle outcome exactly once. A stored sync marker short-circuits
 * repeated calls from REST/WS or from a reconnected client.
 */

/**
 * v1.84: did this participant actually fight in the battle?
 *
 * A co-op ally who only stood on the field used to receive the same XP roll as
 * the players who did the killing (`syncJoinedParticipant` mirrored the host
 * pipeline for every player participant), so idling in somebody else's PvE
 * fight levelled you up. Participation means "dealt or attempted damage":
 * a weapon shot/hit on the participant, or an attack line in the battle log.
 * Movement, stance changes and item use alone do not count.
 */
export function participantActed(state: BattleState, participantId: string): boolean {
  const participant = state.participants.find((entry) => entry.id === participantId);
  if (!participant) return false;
  if ((participant.weaponShots ?? 0) > 0 || (participant.weaponHits ?? 0) > 0) return true;
  return (state.log ?? []).some(
    (entry) =>
      entry.actor === participantId
      && (entry.type === 'hit' || entry.type === 'crit' || entry.type === 'miss'),
  );
}

/**
 * v0.6-LAN: a joined character receives their own XP roll, level-up and loot
 * roll. This deliberately mirrors the host pipeline without touching the
 * host's exact reward order, which the single-player tests pin.
 */
function syncJoinedParticipant(
  db: Database.Database,
  state: BattleState,
  participant: Participant,
  items: Item[],
  mobs: Mob[],
  config: BattleConfig,
  levelTable: LevelTable,
  world: WorldFile,
  rng: () => number,
  perks: Perk[],
  professions: Profession[],
  quests: Quest[],
  contracts: Contract[],
  armorSets: ArmorSet[],
): BattleRewards {
  const character = getCharacter(db, Number(participant.refId));
  if (!character) return emptyRewards();
  const rewards = emptyRewards();
  const isEnemy = participant.side === 'enemy';

  // Ammo is settled before loot so a dropped pack of the same caliber is not
  // mistaken for the starting rows.
  const weaponId = participant.equipment.weaponId;
  const weapon = weaponId ? items.find((item) => item.id === weaponId) : undefined;
  settleAmmoAfterBattle(db, participant, weapon, items);

  if (state.status === 'victory' && !isEnemy) {
    const perkBonuses = getCharacterPerkBonuses(db, perks);
    const professionBonuses = getCharacterProfessionBonuses(db, professions);
    const xp = battleVictoryXp({
      state,
      mobs,
      playerLevel: character.level,
      config,
      xpBonusMult: perkBonuses.xpBonusMult,
    });
    // v1.84: an ally who never attacked in this fight earns no experience.
    const earned = participantActed(state, participant.id) ? xp : 0;
    rewards.xp = earned;

    let newXp = character.xp + earned;
    let levelable = {
      str: character.str,
      agi: character.agi,
      int: character.int,
      end: character.end,
      per: character.per,
      intel: character.intel,
      // v0.22 fix: set/gear HP can exceed the persisted ceiling; clamp before
      // writing so the DB CHECK (hp_current <= hp_max) stays valid.
      hp: Math.min(participant.hp, character.hp_max),
      hpMax: character.hp_max,
      apMax: character.ap_max,
      level: character.level,
      perkPoints: character.perk_points,
      statPoints: character.stat_points,
    };
    const maxLevel = Math.max(...levelTable.levels.map((l) => l.level));
    let capXpBonus = 0;
    if (character.level >= maxLevel && earned > 0) {
      capXpBonus = Math.floor(earned / 10);
      newXp = character.xp;
    }
    while (
      levelable.level < maxLevel &&
      newXp >= xpToNextLevel({ level: levelable.level, config: config.xp, levelTable })
    ) {
      const need = xpToNextLevel({ level: levelable.level, config: config.xp, levelTable });
      const up = applyLevelUp({
        character: levelable,
        newLevel: levelable.level + 1,
        levelTable,
        perkBonuses,
        professionBonuses,
      });
      if (!up.leveled) break;
      levelable = up.character;
      newXp -= need;
    }
    rewards.levelUp = levelable.level > character.level;
    if (rewards.levelUp) rewards.newLevel = levelable.level;

    rewards.loot = collectLoot(
      state,
      mobs,
      rng,
      professionBonuses.lootBonusMult,
      spawnConfigGolden(config.spawn),
      resourceDropMultiplier(world, state.context.locationId, perkBonuses),
      perkBonuses.resourceQtyMult,
      eliteZoneDropFor(world, state.context.locationId, config),
    );
    rewards.loot.push(
      ...rollArmorSetDrops(state, mobs, armorSets, rng, character.profession),
      ...rollRecipeDrops(state, mobs, items, rng, character.profession),
    );
    const streaks = loadResourceStreaks(db, character.id);
    const forced = applyResourcePity(rewards.loot, streaks);
    if (forced.length > 0) rewards.loot.push(...forced);
    saveResourceStreaks(db, character.id, streaks);
    {
      const result = grantLoot(db, rewards.loot, items, quests);
      rewards.loot = result.granted;
      if (result.overflow.length > 0) rewards.overflow = result.overflow;
    }

    if (state.context.factionVictimId) {
      recordFactionAttack(db, state.context.factionVictimId);
    }

    const killed = new Map<string, number>();
    for (const enemy of state.participants) {
      if (
        enemy.kind !== 'mob' ||
        enemy.hp > 0 ||
        !enemy.refId ||
        sideOf(enemy) !== 'enemy'
      ) continue;
      killed.set(enemy.refId, (killed.get(enemy.refId) ?? 0) + 1);
    }
    for (const [mobId, count] of killed) onKill(db, mobId, count, quests);
    for (const [mobId, count] of killed) onContractKill(db, mobId, count, contracts);

    updateCharacter(db, {
      id: character.id,
      ...(capXpBonus > 0 ? { money: character.money + capXpBonus } : {}),
      xp: newXp,
      level: levelable.level,
      str: levelable.str,
      agi: levelable.agi,
      int: levelable.int,
      end: levelable.end,
      per: levelable.per,
      intel: levelable.intel,
      hp_current: levelable.hp,
      hp_max: levelable.hpMax,
      ap_max: levelable.apMax,
      perk_points: levelable.perkPoints,
      stat_points: levelable.statPoints,
      psi_current: participant.psi ?? character.psi_current,
    });
    if (participant.hp < character.hp_current) {
      incrementSkill(
        db,
        'armor',
        config.skills.armor,
        perkBonuses.skillGrowthMult *
          (state.context.missionId !== undefined ? 0.5 : 1),
      );
    }
    recordPlayerMurders(db, character, state, mobs, state.context.locationId);
  } else if (state.status === 'defeat' && !isEnemy) {
    const moneyLost = character.money - Math.floor(character.money * 0.9);
    rewards.moneyLost = moneyLost;
    updateCharacter(db, {
      id: character.id,
      hp_current: 1,
      money: Math.floor(character.money * 0.9),
      location_id: deathRespawnLocation(db, character.id, world),
      psi_current: participant.psi ?? character.psi_current,
      outlaw_until: null,
    });
    // v1.89: death drops the whole backpack; the weapon is lost on a 10% roll.
    const drop = dropBagOnDeath(db, character.id, participant, items, rng);
    rewards.lostBag = drop.lost;
    rewards.weaponLost = drop.weaponLost;
  } else {
    // A joined enemy only loses when the player side won; when the player side
    // was defeated, that enemy was on the winning team and keeps their HP.
    const lost = state.status === 'victory' && isEnemy;
    updateCharacter(db, {
      id: character.id,
      hp_current: lost ? 1 : Math.min(character.hp_max, Math.max(1, participant.hp)),
      psi_current: participant.psi ?? character.psi_current,
    });
  }

  applyWear(db, participant, items, config, rng);
  return rewards;
}

/**
 * v0.96: leaderboard counters for one player-controlled battle participant.
 * Kills count defeated participants on the opposing side; PvP kills/deaths
 * track player-vs-player events; deaths count a participant left at 0 HP.
 */
function recordParticipantBattleStats(
  db: Database.Database,
  state: BattleState,
  participant: Participant,
  mobs: Mob[] = [],
): void {
  const characterId = Number(participant.refId);
  if (!Number.isInteger(characterId) || characterId <= 0) return;
  const side = sideOf(participant);
  const opposingSide = side === 'player' ? 'enemy' : 'player';
  const notFled = state.status !== 'fled';
  const defeated = notFled
    ? state.participants.filter(
        (other) =>
          other !== participant &&
          other.hp <= 0 &&
          sideOf(other) === opposingSide &&
          (other.kind === 'mob' || other.kind === 'player'),
      )
    : [];
  // v1.76: defeated mobs tagged boss_candidate feed the boss achievements.
  const bossKills = defeated.filter((other) => {
    if (other.kind !== 'mob' || sideOf(other) !== 'enemy') return false;
    const mob = mobs.find((entry) => entry.id === other.refId);
    return mob?.tags.includes('boss_candidate') ?? false;
  }).length;
  const deaths = participant.hp <= 0 ? 1 : 0;
  let battlesWon = 0;
  let battlesLost = 0;
  if (state.status === 'victory') {
    if (side === 'player') battlesWon = 1;
    else battlesLost = 1;
  } else if (state.status === 'defeat') {
    if (side === 'player') battlesLost = 1;
    else battlesWon = 1;
  }
  recordBattleStats(db, characterId, {
    kills: defeated.length,
    deaths,
    pvpKills: defeated.filter((other) => other.kind === 'player').length,
    pvpDeaths: deaths > 0 ? 1 : 0,
    battlesWon,
    battlesLost,
    bossKills,
  });
}

function syncAfterBattleInternal(
  params: SyncAfterBattleParams,
  callerCharacterId: number | null,
): SyncAfterBattleResult {
  const { db, state, items, mobs, config, levelTable, world, lang } = params;
  const rng = params.rng ?? Math.random;

  return db.transaction(() => {
    const hostId = state.context.hostCharacterId;
    const current = hostId ? getCharacter(db, hostId) : getCharacter(db);
    if (!current) throw new Error('syncAfterBattle: character_not_found');

    const saved = getSyncStatus(db, state.id);
    if (saved?.syncedAt) {
      const byCharacterId = saved.rewardsByCharacterId ?? {};
      const viewerId = callerCharacterId ?? current.id;
      return {
        character: current,
        rewards: byCharacterId[String(viewerId)] ?? saved.rewards ?? emptyRewards(),
        rewardsByCharacterId: byCharacterId,
        logEntries: [],
      };
    }
    if (state.status === 'active') {
      return {
        character: current,
        rewards: emptyRewards(),
        rewardsByCharacterId: {},
        logEntries: [],
      };
    }

    const player = state.participants.find(
      (p) => p.kind === 'player' && p.id === 'player',
    ) ?? state.participants.find((p) => p.kind === 'player' && p.side !== 'enemy');
    const now = new Date().toISOString();
    const entries: BattleLogEntry[] = [];
    const log = (text: string) =>
      entries.push({ round: state.round, actor: 'system', type: 'system', text, createdAt: now });

    let character = current;
    const rewards = emptyRewards();
    // v0.5-fix: Swift Learner also speeds armor training, so the bonus is
    // resolved once for the whole outcome pipeline.
    const perkBonuses = getCharacterPerkBonuses(db, params.perks ?? []);

    // v0.5-fix: settle ammo before any loot is added. The starting-row
    // snapshot cannot distinguish merged loot of the same caliber, and defeat
    // must consume ammo too.
    {
      const weaponId = player?.equipment.weaponId;
      const weapon = weaponId ? items.find((i) => i.id === weaponId) : undefined;
      const settlement = settleAmmoAfterBattle(db, player, weapon, items);
      if (settlement.drained) log(t('battle.log.ammo_empty', lang, {}));
    }

    if (state.status === 'victory') {
      // v0.2-B1a-fix: the same bonuses drive XP and the persisted HP/AP on
      // level up, so they are computed once (see perkBonuses above).
      const professionBonuses = getCharacterProfessionBonuses(
        db,
        params.professions ?? [],
      );
      const xp = battleVictoryXp({
        state,
        mobs,
        playerLevel: current.level,
        config,
        xpBonusMult: perkBonuses.xpBonusMult,
      });
      // v1.84: experience is earned by fighting, not by standing in the fight.
      const earned = player && !participantActed(state, player.id) ? 0 : xp;
      rewards.xp = earned;
      if (earned > 0) log(t('battle.log.xp_reward', lang, { xp: earned }));
      else if (xp > 0) log(t('battle.log.xp_no_participation', lang, {}));

      let newXp = current.xp + earned;
      let levelable = {
        str: current.str,
        agi: current.agi,
        int: current.int,
        end: current.end,
        per: current.per,
        intel: current.intel,
        // v0.22 fix: see the host branch above.
        hp: Math.min(player?.hp ?? current.hp_current, current.hp_max),
        hpMax: current.hp_max,
        apMax: current.ap_max,
        level: current.level,
        perkPoints: current.perk_points,
      statPoints: current.stat_points,
      };
      const maxLevel = Math.max(...levelTable.levels.map((l) => l.level));
      // v1.49: at the level cap earned XP is converted to army tags instead of
      // disappearing into a dead counter.
      let capXpBonus = 0;
      if (current.level >= maxLevel && earned > 0) {
        capXpBonus = Math.floor(earned / 10);
        newXp = current.xp;
        if (capXpBonus > 0) log(t('battle.log.xp_cap_money', lang, { money: capXpBonus }));
      }
      while (
        levelable.level < maxLevel &&
        newXp >= xpToNextLevel({ level: levelable.level, config: config.xp, levelTable })
      ) {
        const need = xpToNextLevel({ level: levelable.level, config: config.xp, levelTable });
        const up = applyLevelUp({
          character: levelable,
          newLevel: levelable.level + 1,
          levelTable,
          perkBonuses,
          professionBonuses,
        });
        if (!up.leveled) break;
        levelable = up.character;
        newXp -= need;
        log(t('battle.log.level_up', lang, { level: levelable.level }));
      }
      rewards.levelUp = levelable.level > current.level;
      if (rewards.levelUp) rewards.newLevel = levelable.level;

      // v0.5: only a won fight against a faction patrol/actor costs reputation.
      // Starting and abandoning a fight no longer farms the contract counter.
      if (state.context.factionVictimId) {
        recordFactionAttack(db, state.context.factionVictimId);
        // v0.89: killing the city's patrols/faction members hurts its
        // prosperity; garrison captures are handled separately below.
        if (!state.context.garrisonLocationId) {
          const defeated = state.participants.filter(
            (participant) =>
              participant.kind === 'mob' &&
              participant.hp <= 0 &&
              sideOf(participant) === 'enemy',
          ).length;
          recordCityHostileAction(
            db,
            { world, items: { version: '', items } },
            state.context.factionVictimId,
            Math.min(6, 2 + Math.floor(defeated / 2)),
            2,
          );
        }
      }
      if (state.context.crimeCityId) {
        recordCityCrimeDefense(
          db,
          { world, items: { version: '', items } },
          state.context.crimeCityId,
          15,
        );
      }
      if (state.context.garrisonLocationId) {
        const siegeRunId = state.context.siegeRunId;
        let settleCapture = true;
        if (siegeRunId !== undefined) {
          const siegeRoom = state.context.siegeRoom ?? 0;
          const siegeRooms = state.context.siegeRooms ?? 1;
          if (siegeRoom < siegeRooms - 1) {
            // Not the final room: the city holds. The run advances, and the
            // capture is settled only after the last wave. Loot, XP and HP
            // still settle normally below.
            advanceSiegeRoom(db, siegeRunId);
            settleCapture = false;
            log(
              t('ui.siege.room_cleared', lang, {
                room: siegeRoom + 1,
                total: siegeRooms,
              }),
            );
          } else {
            // Final room: mark the run completed before the capture pipeline
            // so a repeated sync cannot pay twice.
            finishSiegeRun(db, siegeRunId, 'completed');
            log(t('ui.siege.captain_done', lang));
          }
        }
        const previousController = state.context.garrisonControllerId ?? null;
        const captured = settleCapture
          ? applyGarrisonVictory(db, world, state, character.faction_id ?? null)
          : null;
        // v0.89: a captured mine/resource site or city damages the previous
        // controller's prosperity.
        if (
          previousController &&
          previousController !== 'neutral' &&
          previousController !== captured?.controllerId
        ) {
          recordCityResourceLoss(
            db,
            { world, items: { version: '', items } },
            state.context.garrisonLocationId,
            previousController,
          );
        }
        // v0.62: a capture pays a trophy and opens a daily income while the
        // faction holds the place. A neutral character can liberate ground but
        // has no faction to hand it to, so no income is recorded.
        if (captured?.controllerId && captured.controllerId === character.faction_id) {
          const location = world.locations.find(
            (entry) => entry.id === state.context.garrisonLocationId,
          );
          if (location) {
            const trophy = recordCapture(db, character.id, location);
            if (trophy.money > 0) {
              updateCharacter(db, {
                id: character.id,
                money: character.money + trophy.money,
              });
              log(
                t('battle.log.territory_captured', lang, {
                  location: t(location.nameKey, lang),
                  money: trophy.money,
                  income: trophy.incomePerDay,
                }),
              );
            }
          }
        }
      }
      if (state.context.blockadeId) {
        markBlockadeCleared(db, state.context.blockadeId);
        log(t('battle.log.blockade_cleared', lang, {}));
      }
      // v0.63: an expedition room is cleared on victory. The last room pays
      // the completion bonus stored in the battle context; earlier rooms only
      // advance the run so the player can start the next fight.
      if (state.context.expeditionRunId !== undefined) {
        const cleared = (state.context.expeditionRoom ?? 0) + 1;
        const rooms = state.context.expeditionRooms ?? 1;
        const run = advanceExpeditionRun(
          db,
          state.context.expeditionRunId,
          cleared,
        );
        if (run?.status === 'completed') {
          const reward = state.context.expeditionReward ?? 0;
          const fresh = getCharacter(db, character.id) ?? character;
          if (reward > 0) {
            updateCharacter(db, { id: fresh.id, money: fresh.money + reward });
            log(t('battle.log.expedition_complete', lang, { money: reward }));
          }
        } else {
          log(t('battle.log.expedition_room', lang, { room: cleared, rooms }));
        }
      }

      rewards.loot = collectLoot(
        state,
        mobs,
        rng,
        professionBonuses.lootBonusMult,
        spawnConfigGolden(config.spawn),
        resourceDropMultiplier(world, state.context.locationId, perkBonuses),
        perkBonuses.resourceQtyMult,
        eliteZoneDropFor(world, state.context.locationId, config),
      );
      rewards.loot.push(
        ...rollArmorSetDrops(state, mobs, params.armorSets ?? [], rng, current.profession),
          ...rollRecipeDrops(state, mobs, items, rng, current.profession),
      );
      // Anti-dry-streak: a resource missing for three victories is forced once.
      const streaks = loadResourceStreaks(db, current.id);
      const forced = applyResourcePity(rewards.loot, streaks);
      if (forced.length > 0) rewards.loot.push(...forced);
      saveResourceStreaks(db, current.id, streaks);
      const missionPlan =
        state.context.missionId !== undefined
          ? missionBattleRewardPlan(db, state, params.missions ?? [])
          : [];
      if (missionPlan.length > 0) {
        // Reserve room for mission rewards so a full backpack cannot swallow
        // the promised reward in favour of ordinary battle loot.
        rewards.loot = filterEntriesWithReserved(
          db,
          rewards.loot,
          missionPlan,
          items,
        );
      }
      // Stage 10b: the lore line is logged only when a tag actually dropped.
      if (rewards.loot.some((reward) => reward.itemId === 'army_tag')) {
        const carrier = state.participants
          .filter((p) => p.kind === 'mob' && p.hp <= 0 && sideOf(p) === 'enemy')
          .map((p) => mobs.find((m) => m.id === p.refId))
          .find(
            (m) =>
              m?.loot.guaranteed.some((g) => g.itemId === 'army_tag') ||
              m?.loot.rare.some((r) => r.itemId === 'army_tag'),
          );
        if (carrier) {
          log(t('battle.log.loot_army_tag', lang, { mob: t(carrier.nameKey, lang) }));
        }
      }
      // v0.4: one line per defeated golden mob, before the loot summary.
      for (const participant of state.participants) {
        if (
          participant.kind !== 'mob' ||
          participant.isGolden !== true ||
          sideOf(participant) !== 'enemy'
        ) continue;
        const goldenMob = mobs.find((m) => m.id === participant.refId);
        if (!goldenMob) continue;
        log(t('battle.log.loot_golden', lang, { mob: t(goldenMob.nameKey, lang) }));
      }
      // Ammo was already settled right after the sync short-circuits (the
      // shared block above the outcome branch); settling again here duplicated
      // the `ammo_empty` log and re-ran the legacy whole-pack removal path.
      {
        const result = grantLoot(db, rewards.loot, items, params.quests ?? []);
        rewards.loot = result.granted;
        if (rewards.loot.length > 0) {
          const names = rewards.loot
            .map((reward) => `${reward.itemId} ×${reward.qty}`)
            .join(', ');
          log(t('battle.log.loot', lang, { loot: names }));
        }
        if (result.overflow.length > 0) {
          rewards.overflow = result.overflow;
          const names = result.overflow
            .map((reward) => `${reward.itemId} ×${reward.qty}`)
            .join(', ');
          log(t('battle.log.loot_overflow', lang, { loot: names }));
        }
      }

      // v0.2-C1a: one kill objective tick per defeated mob (5 rats → +5).
      // v0.6-LAN3: the same counter advances the active repeatable contract.
      {
        const killed = new Map<string, number>();
        for (const participant of state.participants) {
          if (
            participant.kind !== 'mob' ||
            participant.hp > 0 ||
            !participant.refId ||
            sideOf(participant) !== 'enemy'
          ) continue;
          killed.set(participant.refId, (killed.get(participant.refId) ?? 0) + 1);
        }
        if (params.quests && params.quests.length > 0) {
          for (const [mobId, count] of killed) onKill(db, mobId, count, params.quests);
        }
        for (const [mobId, count] of killed) {
          onContractKill(db, mobId, count, params.contracts ?? []);
        }
      }

      character = updateCharacter(db, {
        id: current.id,
        ...(capXpBonus > 0 ? { money: current.money + capXpBonus } : {}),
        xp: newXp,
        level: levelable.level,
        str: levelable.str,
        agi: levelable.agi,
        int: levelable.int,
        end: levelable.end,
        per: levelable.per,
        intel: levelable.intel,
        hp_current: levelable.hp,
        hp_max: levelable.hpMax,
        ap_max: levelable.apMax,
        perk_points: levelable.perkPoints,
      stat_points: levelable.statPoints,
        psi_current: player?.psi ?? current.psi_current,
      });

      // v1.19: killing bots raises host heat and fulfils an active guild
      // bounty contract with an extra money reward.
      {
        const victoryNow = Date.now();
        const killedAgentIds = [
          ...new Set(
            state.participants
              .filter(
                (participant) =>
                  participant.kind === 'mob' &&
                  sideOf(participant) === 'enemy' &&
                  participant.hp <= 0 &&
                  participant.refId?.startsWith('agent_'),
              )
              .map((participant) =>
                Number(participant.refId!.slice('agent_'.length)),
              )
              .filter((id) => Number.isInteger(id) && id > 0),
          ),
        ];
        let bountyBonus = 0;
        for (const agentId of killedAgentIds) {
          recordMetricEvent(db, 'agent_killed', victoryNow);
          addHostHeat(db, current.id, 8, victoryNow);
          const bounty = resolveBountyKilled(
            db,
            current.id,
            agentId,
            victoryNow,
            current.name,
          );
          if (bounty) {
            bountyBonus += bounty.reward;
            log(t('battle.log.bounty_paid', lang, { reward: bounty.reward }));
          }
        }
        if (state.context.factionVictimId) {
          addHostHeat(db, current.id, 3, victoryNow);
        }
        if (bountyBonus > 0) {
          const fresh = getCharacter(db, current.id);
          if (fresh) {
            character = updateCharacter(db, {
              id: current.id,
              money: fresh.money + bountyBonus,
            });
          }
        }
      }

      // v0.2-C2b-fix: room progression is part of the battle outcome. The run
      // advances (or completes on the boss room) inside the same transaction,
      // so the client no longer has to hint the cleared room.
      advanceDungeonAfterVictory(
        db,
        state,
        params.dungeons ?? [],
        rewards,
        current.name,
        items,
      );
      // The run belongs to the host, so the payout must run in the host's
      // character context even when a joined ally delivered the last hit.
      runWithCharacter(current.id, () => {
        advanceMissionAfterVictory(
          db,
          state,
          params.missions ?? [],
          lang,
          log,
          rewards,
          params.militaryRanks ?? [],
          items,
          {
            levelTable,
            xpConfig: config.xp,
            perkBonuses,
            professionBonuses: getCharacterProfessionBonuses(
              db,
              params.professions ?? [],
            ),
          },
        );
        syncMilitaryRanks(db, params.militaryRanks ?? []);
        if (state.context.caravanId !== undefined) {
          const itemId = claimCaravan(
            db,
            items,
            state.context.caravanId,
            current.id,
            current.faction_id ?? null,
          );
          if (itemId) {
            rewards.loot.push({ itemId, qty: 1 });
            const item = items.find((entry) => entry.id === itemId);
            log(
              t('battle.log.caravan_robbed', lang, {
                item: item ? t(item.nameKey, lang) : itemId,
              }),
            );
          }
        }
      });
    } else if (state.status === 'defeat') {
      const moneyLost = current.money - Math.floor(current.money * 0.9);
      rewards.moneyLost = moneyLost;
      // v1.19: dying to bots cools host heat and feeds the death gauge.
      if (state.participants.some((participant) => participant.refId?.startsWith('agent_'))) {
        recordMetricEvent(db, 'player_death');
        addHostHeat(db, current.id, -30);
      }
      // v0.6: a failed operation sends the squad back to its own enlistment
      // office, not to the world start city.
      const missionOffice = state.context.missionId
        ? getMission(state.context.missionId, params.missions ?? [])?.officeLocationId
        : undefined;
      character = updateCharacter(db, {
        id: current.id,
        hp_current: 1,
        money: Math.floor(current.money * 0.9),
        location_id: missionOffice ?? deathRespawnLocation(db, current.id, world),
        psi_current: player?.psi ?? current.psi_current,
        outlaw_until: null,
      });
      // v0.2-C2a: a defeat ends the dungeon run — the player is already in the
      // starting city, so the run cannot be resumed.
      const activeRun = getActiveRun(db);
      if (activeRun) {
        exitDungeon(db, activeRun, 'failed');
      }
      if (state.context.missionRunId !== undefined) {
        failMissionRun(db, state.context.missionRunId);
      }
      if (state.context.garrisonLocationId) {
        applyGarrisonDefeat(db, world, state);
        // v1.72: a lost siege ends the run; the run is retried from scratch.
        if (state.context.siegeRunId !== undefined) {
          finishSiegeRun(db, state.context.siegeRunId, 'failed');
          log(t('ui.siege.failed', lang));
        }
      }
      if (state.context.expeditionRunId !== undefined) {
        failExpeditionRun(db, state.context.expeditionRunId);
      }
      // v1.89: death drops the whole backpack (equipped slots are kept); the
      // equipped weapon is lost on a 10% roll. Replaces the old 25% resource
      // loss and the Thrifty-person keep ratio.
      const deathDrop = dropBagOnDeath(db, current.id, player, items, rng);
      rewards.lostBag = deathDrop.lost;
      rewards.weaponLost = deathDrop.weaponLost;
      // v0.34: an advanced agent that killed the player takes a share of the
      // lost goods as wealth (the player already lost the bag above).
      const lostValue = deathDrop.lostValue;
      const markedKillers = new Set<number>();
      for (const participant of state.participants) {
        if (!participant.refId?.startsWith('agent_') || participant.hp <= 0) continue;
        const agent = getAgent(db, Number(participant.refId.slice('agent_'.length)));
        if (!agent) continue;
        agent.wealth += Math.floor(lostValue * 0.5);
        agent.aggression = Math.min(100, agent.aggression + 10);
        // v0.72: the surviving bot that killed the player becomes an outlaw.
        markAgentOutlaw(db, agent, Date.now());
        if (!markedKillers.has(agent.id)) {
          markedKillers.add(agent.id);
          addFeedEvent(db, 'agent_kill', {
            nameKey: agent.nameKey,
            targetName: current.name,
            locationId: agent.locationId,
            locationNameKey: `location.${agent.locationId}.name`,
          });
        }
        saveAgent(db, agent);
      }
      if (deathDrop.lost.length > 0) {
        log(
          t('battle.log.death_bag_lost', lang, {
            items: deathDrop.lost.map((entry) => `${entry.itemId} ×${entry.qty}`).join(', '),
          }),
        );
      }
      if (deathDrop.weaponLost) {
        log(t('battle.log.death_weapon_lost', lang, {}));
      }
    } else {
      character = updateCharacter(db, {
        id: current.id,
        hp_current: Math.min(current.hp_max, player?.hp ?? current.hp_current),
        psi_current: player?.psi ?? current.psi_current,
      });
      // v0.6: fleeing a mission room aborts the operation, but a mob that
      // panics and leaves the battlefield does not count against the squad.
      // v1.49: the same applies to an expedition run so a player who leaves
      // the fight is not stuck with an active run blocking new offers.
      if (playerInitiatedFlee(state)) {
        if (state.context.missionRunId !== undefined) {
          failMissionRun(db, state.context.missionRunId);
        }
        if (state.context.expeditionRunId !== undefined) {
          failExpeditionRun(db, state.context.expeditionRunId);
        }
      }
    }

    // v0.72: a player-side victory over human enemies marks the host outlaw
    // and writes a dark chronicle line.
    if (state.status === 'victory') {
      recordPlayerMurders(db, character, state, mobs, state.context.locationId);
    }

    // v0.2-B3: armor is learned by taking hits — exactly one use per battle
    // in which the player lost HP, regardless of the number of hits.
    if (player && player.hp < current.hp_current) {
      incrementSkill(
        db,
        'armor',
        config.skills.armor,
        perkBonuses.skillGrowthMult *
          (state.context.missionId !== undefined ? 0.5 : 1),
      );
    }

    applyWear(db, player, items, config, rng);

    const rewardsByCharacterId: Record<string, BattleRewards> = {
      [String(current.id)]: rewards,
    };

    // v0.6-LAN: every joined player now goes through the same outcome pipeline
    // as the host (their own XP roll, level-up, loot roll and quest credit).
    for (const participant of state.participants) {
      if (participant.kind !== 'player' || participant.refId === String(current.id)) continue;
      const characterId = Number(participant.refId);
      if (!Number.isInteger(characterId) || characterId <= 0) continue;
      runWithCharacter(characterId, () => {
        rewardsByCharacterId[String(characterId)] = syncJoinedParticipant(
          db,
          state,
          participant,
          items,
          mobs,
          config,
          levelTable,
          world,
          rng,
          params.perks ?? [],
          params.professions ?? [],
          params.quests ?? [],
          params.contracts ?? [],
          params.armorSets ?? [],
        );
      });
    }

    // v0.96: record leaderboard counters for every character in the fight.
    for (const participant of state.participants) {
      if (participant.kind !== 'player') continue;
      recordParticipantBattleStats(db, state, participant, mobs);
    }

    markSynced(db, state.id, {
      hostCharacterId: current.id,
      byCharacterId: rewardsByCharacterId,
    });
    const viewerId = callerCharacterId ?? current.id;
    return {
      character,
      rewards: rewardsByCharacterId[String(viewerId)] ?? rewards,
      rewardsByCharacterId,
      logEntries: entries,
    };
  })();
}

/**
 * Runs the outcome once. The host pipeline always executes in the host's
 * character context, even when a joined ally ended the battle; the captured
 * caller id only selects which reward block is returned to the caller.
 */
export function syncAfterBattle(params: SyncAfterBattleParams): SyncAfterBattleResult {
  const hostId = params.state.context.hostCharacterId;
  const callerId = contextCharacterId();
  if (hostId !== undefined && callerId !== hostId) {
    return runWithCharacter(hostId, () =>
      syncAfterBattleInternal(params, callerId),
    );
  }
  return syncAfterBattleInternal(params, callerId);
}
