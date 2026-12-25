import type Database from 'better-sqlite3';
import { addItem } from '../../db/inventory-repo';
import { canFitEntries } from '../items/capacity';
import type { Item } from '../../schemas/items';
import type { BattleConfig } from '../../schemas/battle_config';
import type { LevelTable } from '../../schemas/level_table';
import type { Perk } from '../../schemas/perks';
import type { Profession } from '../../schemas/professions';
import type { CharacterRow } from '../../db/character-repo';
import { getCharacter, updateCharacter } from '../../db/character-repo';
import { applyLevelUp, xpToNextLevel } from '../battle/formulas';
import { getCharacterPerkBonuses } from '../entities/perk';
import { getCharacterProfessionBonuses } from '../entities/profession';

/**
 * v1.85: a solved mini-game is schoolwork, so besides the supply gift it pays
 * experience. 50 points is deliberately small next to a battle reward
 * (`battleVictoryXp` scales with the pack), but it is repeatable on demand, so
 * it must not become the main levelling route.
 */
export const PC_TASK_XP = 50;

export interface ParentalExperience {
  xp: number;
  levelUp: boolean;
  newLevel: number | null;
  /** At the level cap the XP is converted into army tags (v1.49 rule). */
  moneyConverted: number;
}

export interface ParentalReward {
  resources: Array<{ itemId: string; qty: number; nameKey: string; iconImage?: string }>;
  item: { itemId: string; qty: number; nameKey: string; iconImage?: string } | null;
  overflow: boolean;
}

const BASE_RESOURCES = ['scrap_metal', 'polymer', 'wood', 'sulfur', 'thread'] as const;

const WEAPON_CHANCE = 0.02;
const ARMOR_CHANCE = 0.1;

function levelOf(item: Item): number {
  return item.requirements?.level ?? 1;
}

/** Items whose gate is closest to the target level (exact matches first). */
function closestByLevel(pool: Item[], targetLevel: number): Item[] {
  if (!pool.length) return pool;
  const best = Math.min(...pool.map((item) => Math.abs(levelOf(item) - targetLevel)));
  return pool.filter((item) => Math.abs(levelOf(item) - targetLevel) === best);
}

function serializeItem(item: Item, qty: number) {
  return {
    itemId: item.id,
    qty,
    nameKey: item.nameKey,
    iconImage: item.iconImage,
  };
}

export function grantParentalReward(
  db: Database.Database,
  items: Item[],
  characterLevel: number,
  rng: () => number = Math.random,
): ParentalReward {
  const reward: ParentalReward = { resources: [], item: null, overflow: false };

  // Raw craft resources: 2 distinct kinds, 2-4 units each.
  const chosen = new Set<string>();
  while (chosen.size < 2) {
    chosen.add(BASE_RESOURCES[Math.floor(rng() * BASE_RESOURCES.length)]);
  }
  const resourceEntries = [...chosen].map((itemId) => ({
    itemId,
    qty: 2 + Math.floor(rng() * 3),
  }));
  if (canFitEntries(db, resourceEntries, items).ok) {
    for (const entry of resourceEntries) {
      const item = items.find((i) => i.id === entry.itemId);
      if (!item) continue;
      addItem(db, entry.itemId, entry.qty);
      reward.resources.push(serializeItem(item, entry.qty));
    }
  } else {
    reward.overflow = true;
  }

  // Gear gift is rare (v1.75): 2% of solved tasks gift a weapon, another 10%
  // an armor piece; every other solution pays only the resources above. Gear
  // stays level appropriate: closest to (player level - 1). No armor-to-weapon
  // fallback — each band keeps its own chance.
  const targetLevel = Math.max(1, characterLevel - 1);
  const gate = (item: Item) => levelOf(item) <= targetLevel + 1;
  const roll = rng();
  const wantWeapon = roll < WEAPON_CHANCE;
  const wantArmor = !wantWeapon && roll < WEAPON_CHANCE + ARMOR_CHANCE;
  const basePool = wantWeapon
    ? items.filter((i) => i.type === 'weapon' && gate(i))
    : wantArmor
      ? items.filter((i) => i.type === 'armor' && gate(i))
      : [];
  const pool = closestByLevel(basePool, targetLevel);
  if (pool.length) {
    if (canFitEntries(db, [{ itemId: pool[0].id, qty: 1 }], items).ok) {
      const gift = pool[Math.floor(rng() * pool.length)];
      addItem(db, gift.id, 1, null, [], true);
      reward.item = serializeItem(gift, 1);
    } else {
      reward.overflow = true;
    }
  }
  return reward;
}

/**
 * v1.85: pay the mini-game experience and apply any level-ups exactly the way
 * a battle victory does — table increments on top of the character's own stats,
 * the level's free perk/stat grant added (not replaced), full HP restore, and
 * army tags instead of dead XP once the cap is reached.
 */
export function grantParentalExperience(params: {
  db: Database.Database;
  character: CharacterRow;
  levelTable: LevelTable;
  config: BattleConfig;
  perks?: Perk[];
  professions?: Profession[];
  amount?: number;
}): ParentalExperience & { character: CharacterRow } {
  const { db, levelTable, config } = params;
  const current = params.character;
  const amount = params.amount ?? PC_TASK_XP;
  const result: ParentalExperience = {
    xp: amount,
    levelUp: false,
    newLevel: null,
    moneyConverted: 0,
  };
  if (amount <= 0) return { ...result, character: current };

  const perkBonuses = getCharacterPerkBonuses(db, params.perks ?? []);
  const professionBonuses = getCharacterProfessionBonuses(db, params.professions ?? []);
  const maxLevel = Math.max(...levelTable.levels.map((entry) => entry.level));

  let newXp = current.xp + amount;
  let levelable = {
    str: current.str,
    agi: current.agi,
    int: current.int,
    end: current.end,
    per: current.per,
    intel: current.intel,
    hp: current.hp_current,
    hpMax: current.hp_max,
    apMax: current.ap_max,
    level: current.level,
    perkPoints: current.perk_points,
    statPoints: current.stat_points,
  };

  if (current.level >= maxLevel) {
    // At the cap XP would sit on a dead counter, so it becomes tags (v1.49).
    result.moneyConverted = Math.floor(amount / 10);
    newXp = current.xp;
  }
  while (
    levelable.level < maxLevel
    && newXp >= xpToNextLevel({ level: levelable.level, config: config.xp, levelTable })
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
  result.levelUp = levelable.level > current.level;
  if (result.levelUp) result.newLevel = levelable.level;

  const character = updateCharacter(db, {
    id: current.id,
    ...(result.moneyConverted > 0 ? { money: current.money + result.moneyConverted } : {}),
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
  });
  return { ...result, character };
}
