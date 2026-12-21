// v0.6: mine-specific encounter helpers. Depth must be able to outlevel the
// player, so mob definitions are scaled in the battle layer instead of being
// forced through the travel "too hard" gate.

import type { Mob } from '../../schemas/mobs';
import type {
  DungeonMineConfig,
  DungeonMineCrateEntry,
  DungeonRoom,
} from '../../schemas/dungeons';
import type { BattleState, HexCoord } from './state';
import { npcEndForLevel, npcRoleFromMob, withNpcEndAndHp } from '../entities/npc-stats';
import { hexKey } from './hex';

const STAT_CAP = 50;

/**
 * Scales one mob template for a mine cell. The base mob level is preserved;
 * depth adds levels, HP, damage and a little raw stats.
 */
export function scaleMobForMine(
  mob: Mob,
  depth: number,
  config: DungeonMineConfig,
): Mob {
  const levelBonus = Math.floor(depth * config.levelPerDepth);
  if (levelBonus <= 0) return mob;
  const hpMult = 1 + levelBonus * config.hpPerLevel;
  const damageMult = 1 + levelBonus * config.damagePerLevel;
  const statBonus = Math.floor(levelBonus * config.statPerLevel);
  const stat = (value: number) => Math.min(STAT_CAP, value + statBonus);
  const min = Math.max(0, Math.round(mob.attack.min * damageMult));
  const targetLevel = Math.min(50, mob.level + levelBonus);
  const scaled: Mob = {
    ...mob,
    level: targetLevel,
    stats: {
      str: stat(mob.stats.str),
      agi: stat(mob.stats.agi),
      int: stat(mob.stats.int),
      end: mob.stats.end,
      per: stat(mob.stats.per),
      intel: stat(mob.stats.intel),
    },
    attack: {
      ...mob.attack,
      min,
      max: Math.max(min, Math.round(mob.attack.max * damageMult)),
      pen: Math.min(100, mob.attack.pen + Math.floor(levelBonus * config.damagePerLevel * 20)),
    },
  };
  return withNpcEndAndHp(
    scaled,
    npcEndForLevel(targetLevel, npcRoleFromMob(mob)),
    Math.max(1, Math.round(mob.hp * hpMult)),
  );
}

export interface MinePackScale {
  /** Server-config spawn.packSizeMultiplier. */
  multiplier?: number;
  /** Server-config spawn.maxPackSize; protects the battlefield spawn hexes. */
  max?: number;
}

function scaledPackSize(base: number, scale?: MinePackScale): number {
  const multiplier = scale?.multiplier ?? 1;
  const max = scale?.max ?? 12;
  return Math.min(max, Math.max(1, Math.round(base * multiplier)));
}

/**
 * Expands a mine cell's mob pool to its pack size by cycling the pool. A pool
 * of two mobs with packSize 6 produces six participants.
 */
export function minePack(room: DungeonRoom, scale?: MinePackScale): string[] {
  if (room.mobIds.length === 0) return [];
  const size = scaledPackSize(room.packSize ?? room.mobIds.length, scale);
  return Array.from({ length: size }, (_, index) => room.mobIds[index % room.mobIds.length]);
}

/** Expands a dynamically spawned boss into its actual battle roster. */
export function mineBossPack(
  boss: { mobIds: string[]; packSize: number },
  scale?: MinePackScale,
): string[] {
  if (boss.mobIds.length === 0) return [];
  return Array.from(
    { length: scaledPackSize(boss.packSize, scale) },
    (_, index) => boss.mobIds[index % boss.mobIds.length],
  );
}

function pickWeighted(
  entries: DungeonMineCrateEntry[],
  rng: () => number,
): DungeonMineCrateEntry {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1];
}

/** v1.49: mine crates follow the v0.88 graded-material ladder by depth. */
export function gradeMineCrateItem(itemId: string, depth: number, rng: () => number): string {
  if (depth < 2) return itemId;
  if (itemId === 'scrap_metal' && rng() < 0.45) {
    return depth >= 5 ? 'heavy_alloy' : 'steel_ingot';
  }
  if (itemId === 'wood' && rng() < 0.45) return depth >= 3 ? 'coal' : 'resin';
  if ((itemId === 'leather' || itemId === 'rat_pelt') && rng() < 0.4) {
    return depth >= 5 ? 'leather_heavy' : 'leather_medium';
  }
  return itemId;
}

/** Rolls one optional crate. Returns null when the mine is quiet. */
export function rollMineCrate(
  config: DungeonMineConfig,
  rng: () => number,
  depth = 0,
): { itemId: string; qty: number } | null {
  if (config.crateChance <= 0 || rng() >= config.crateChance) return null;
  const entry = pickWeighted(config.crateLoot, rng);
  const qty =
    entry.minQty + Math.floor(rng() * (entry.maxQty - entry.minQty + 1));
  return { itemId: gradeMineCrateItem(entry.itemId, depth, rng), qty: Math.max(1, qty) };
}

/**
 * Picks a free hex for a crate: not on any participant, obstacle or map edge
 * clutter. The caller stores it in BattleState.crates.
 */
export function pickCrateHex(
  state: BattleState,
  rng: () => number,
): HexCoord | null {
  const blocked = new Set<string>();
  for (const participant of state.participants) blocked.add(hexKey(participant.hex));
  for (const obstacle of state.map.obstacles) blocked.add(hexKey(obstacle.hex));
  const candidates: HexCoord[] = [];
  for (let q = 0; q < state.map.width; q += 1) {
    for (let r = 0; r < state.map.height; r += 1) {
      if (!blocked.has(`${q},${r}`)) candidates.push({ q, r });
    }
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}
