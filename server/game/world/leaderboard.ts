// v0.96: server-wide player leaderboard. Experience and economy are computed
// from the live rows; kill rate comes from the persisted player_stats counters.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Item } from '../../schemas/items';
import { xpToNextLevel } from '../battle/formulas';
import { getPlayerStats } from '../../db/player-stats-repo';
import { listAgents, type WorldAgent } from '../../db/agent-repo';
import { ensureAgents } from './agents';

export type LeaderboardSort = 'experience' | 'kills' | 'economy';

export const LEADERBOARD_SORTS: LeaderboardSort[] = ['experience', 'kills', 'economy'];
export const LEADERBOARD_LIMIT = 100;

export interface LeaderboardEntry {
  characterId: number;
  name: string;
  level: number;
  profession: string | null;
  factionId: string | null;
  portrait: string;
  gender: string;
  hasCustomPortrait: boolean;
  /** v0.96: AI world agents fill the board when the server has no characters. */
  isBot?: boolean;
  nameKey?: string;
  agentId?: number;
  archetype?: string;
  points: number;
  experience: {
    totalXp: number;
    xp: number;
    xpNext: number;
  };
  kills: {
    kills: number;
    deaths: number;
    pvpKills: number;
    pvpDeaths: number;
    killRate: number;
    battlesWon: number;
    battlesLost: number;
  };
  economy: {
    wealth: number;
    money: number;
    itemsValue: number;
    bankValue: number;
  };
}

interface CharacterRow {
  id: number;
  name: string;
  level: number;
  xp: number;
  money: number;
  profession: string | null;
  faction_id: string | null;
  portrait: string;
  gender: string;
  has_custom_portrait: number;
}

function totalExperience(
  gameData: Pick<GameData, 'levelTable' | 'battleConfig'>,
  level: number,
  xp: number,
): number {
  const levelTable = gameData.levelTable;
  const config = gameData.battleConfig.xp;
  let total = 0;
  for (let lvl = 1; lvl < level; lvl += 1) {
    total += xpToNextLevel({ level: lvl, config, levelTable });
  }
  return total + Math.max(0, xp);
}

function itemValueMap(items: Item[]): Map<string, number> {
  return new Map(items.map((item) => [item.id, Math.max(0, item.price ?? 0)]));
}

function inventoryValue(
  rows: Array<{ item_id: string; qty: number }>,
  values: Map<string, number>,
): number {
  return rows.reduce(
    (sum, row) => sum + (values.get(row.item_id) ?? 0) * Math.max(0, row.qty),
    0,
  );
}

function parseSort(raw: unknown): LeaderboardSort {
  return raw === 'kills' || raw === 'economy' ? raw : 'experience';
}

function buildEntries(db: Database.Database, gameData: GameData): LeaderboardEntry[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.level, c.xp, c.money, c.profession, c.faction_id,
              c.portrait, c.gender,
              EXISTS (SELECT 1 FROM character_portraits cp WHERE cp.character_id = c.id) AS has_custom_portrait
       FROM characters c
       ORDER BY c.id`,
    )
    .all() as CharacterRow[];
  const values = itemValueMap((gameData.items?.items ?? []) as Item[]);
  const inventoryRows = db
    .prepare('SELECT character_id, item_id, qty FROM inventory')
    .all() as Array<{ character_id: number; item_id: string; qty: number }>;
  const bankRows = db
    .prepare('SELECT character_id, item_id, qty FROM bank_items')
    .all() as Array<{ character_id: number; item_id: string; qty: number }>;
  const inventoryByChar = new Map<number, Array<{ item_id: string; qty: number }>>();
  for (const row of inventoryRows) {
    const list = inventoryByChar.get(row.character_id) ?? [];
    list.push(row);
    inventoryByChar.set(row.character_id, list);
  }
  const bankByChar = new Map<number, Array<{ item_id: string; qty: number }>>();
  for (const row of bankRows) {
    const list = bankByChar.get(row.character_id) ?? [];
    list.push(row);
    bankByChar.set(row.character_id, list);
  }

  return rows.map((row) => {
    const stats = getPlayerStats(db, row.id);
    const itemsValue = inventoryValue(inventoryByChar.get(row.id) ?? [], values);
    const bankValue = inventoryValue(bankByChar.get(row.id) ?? [], values);
    const wealth = Math.max(0, row.money) + itemsValue + bankValue;
    const killRate =
      stats.deaths > 0
        ? Math.round((stats.kills / stats.deaths) * 100) / 100
        : stats.kills;
    const xpNext = xpToNextLevel({
      level: row.level,
      config: gameData.battleConfig.xp,
      levelTable: gameData.levelTable,
    });
    return {
      characterId: row.id,
      name: row.name,
      level: row.level,
      profession: row.profession,
      factionId: row.faction_id,
      portrait: row.portrait,
      gender: row.gender,
      hasCustomPortrait: row.has_custom_portrait === 1,
      points: 0,
      experience: {
        totalXp: totalExperience(gameData, row.level, row.xp),
        xp: Math.max(0, row.xp),
        xpNext,
      },
      kills: {
        kills: stats.kills,
        deaths: stats.deaths,
        pvpKills: stats.pvpKills,
        pvpDeaths: stats.pvpDeaths,
        killRate,
        battlesWon: stats.battlesWon,
        battlesLost: stats.battlesLost,
      },
      economy: {
        wealth,
        money: Math.max(0, row.money),
        itemsValue,
        bankValue,
      },
    };
  });
}

function botKillStats(agent: WorldAgent): LeaderboardEntry['kills'] {
  // World agents do not persist kill counters; aggression/archetype are the
  // honest available signal for the fallback board: killers are the fighters.
  const kills =
    agent.archetype === 'killer'
      ? Math.max(1, Math.round(agent.level / 2) + Math.floor(agent.aggression / 20))
      : 0;
  const deaths = agent.deadAt ? 1 : 0;
  const killRate =
    deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills;
  return {
    kills,
    deaths,
    pvpKills: agent.archetype === 'killer' ? kills : 0,
    pvpDeaths: deaths,
    killRate,
    battlesWon: agent.archetype === 'killer' ? kills : 0,
    battlesLost: deaths,
  };
}

/** Fallback board: persistent AI world agents when no characters exist. */
function buildBotEntries(db: Database.Database, gameData: GameData): LeaderboardEntry[] {
  ensureAgents(db, gameData);
  const agents = listAgents(db);
  if (agents.length === 0) return [];
  const values = itemValueMap((gameData.items?.items ?? []) as Item[]);
  const stockRows = db
    .prepare('SELECT agent_id, item_id, qty FROM agent_items')
    .all() as Array<{ agent_id: number; item_id: string; qty: number }>;
  const stockByAgent = new Map<number, Array<{ item_id: string; qty: number }>>();
  for (const row of stockRows) {
    const list = stockByAgent.get(row.agent_id) ?? [];
    list.push(row);
    stockByAgent.set(row.agent_id, list);
  }
  return agents.map((agent) => {
    const itemsValue = inventoryValue(stockByAgent.get(agent.id) ?? [], values);
    const wealth = Math.max(0, agent.wealth) + itemsValue;
    const kills = botKillStats(agent);
    const xpNext = xpToNextLevel({
      level: agent.level,
      config: gameData.battleConfig.xp,
      levelTable: gameData.levelTable,
    });
    return {
      characterId: -agent.id,
      agentId: agent.id,
      isBot: true,
      nameKey: agent.nameKey,
      name: agent.nameKey,
      level: agent.level,
      profession: agent.profession,
      factionId: agent.factionId,
      archetype: agent.archetype,
      portrait: 'male_wanderer',
      gender: 'male',
      hasCustomPortrait: false,
      points: 0,
      experience: {
        totalXp: totalExperience(gameData, agent.level, agent.xp),
        xp: Math.max(0, agent.xp),
        xpNext,
      },
      kills,
      economy: {
        wealth,
        money: Math.max(0, agent.wealth),
        itemsValue,
        bankValue: 0,
      },
    };
  });
}

function metricPoints(entry: LeaderboardEntry, sort: LeaderboardSort): number {
  if (sort === 'kills') return entry.kills.killRate;
  if (sort === 'economy') return entry.economy.wealth;
  return entry.experience.totalXp;
}

function compareEntries(sort: LeaderboardSort) {
  return (a: LeaderboardEntry, b: LeaderboardEntry): number => {
    const primary = metricPoints(b, sort) - metricPoints(a, sort);
    if (primary !== 0) return primary;
    if (sort !== 'experience') {
      const xp = b.experience.totalXp - a.experience.totalXp;
      if (xp !== 0) return xp;
    }
    if (sort === 'kills') {
      const kills = b.kills.kills - a.kills.kills;
      if (kills !== 0) return kills;
    }
    if (sort === 'economy') {
      const money = b.economy.money - a.economy.money;
      if (money !== 0) return money;
    }
    return a.name.localeCompare(b.name) || a.characterId - b.characterId;
  };
}

export function getLeaderboard(
  db: Database.Database,
  gameData: GameData,
  rawSort: unknown,
  viewerCharacterId: number | null,
): {
  sort: LeaderboardSort;
  total: number;
  entries: Array<LeaderboardEntry & { rank: number }>;
  me: (LeaderboardEntry & { rank: number }) | null;
} {
  const sort = parseSort(rawSort);
  const humanEntries = buildEntries(db, gameData);
  const baseEntries = humanEntries.length > 0
    ? humanEntries
    : buildBotEntries(db, gameData);
  const sorted = baseEntries
    .map((entry) => ({ ...entry, points: metricPoints(entry, sort) }))
    .sort(compareEntries(sort));
  const ranked = sorted.map((entry, index) => ({ ...entry, rank: index + 1 }));
  const me =
    viewerCharacterId !== null
      ? ranked.find((entry) => entry.characterId === viewerCharacterId) ?? null
      : null;
  return {
    sort,
    total: ranked.length,
    entries: ranked.slice(0, LEADERBOARD_LIMIT),
    me,
  };
}
