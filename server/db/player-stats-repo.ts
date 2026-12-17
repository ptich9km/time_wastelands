// v0.96: battle counters for the server leaderboard.

import type Database from 'better-sqlite3';

export interface PlayerStats {
  characterId: number;
  kills: number;
  deaths: number;
  pvpKills: number;
  pvpDeaths: number;
  battlesWon: number;
  battlesLost: number;
  updatedAt: string | null;
}

export interface PlayerStatsDelta {
  kills?: number;
  deaths?: number;
  pvpKills?: number;
  pvpDeaths?: number;
  battlesWon?: number;
  battlesLost?: number;
}

interface StatsRow {
  character_id: number;
  kills: number;
  deaths: number;
  pvp_kills: number;
  pvp_deaths: number;
  battles_won: number;
  battles_lost: number;
  updated_at: string;
}

function toStats(row: StatsRow): PlayerStats {
  return {
    characterId: row.character_id,
    kills: row.kills,
    deaths: row.deaths,
    pvpKills: row.pvp_kills,
    pvpDeaths: row.pvp_deaths,
    battlesWon: row.battles_won,
    battlesLost: row.battles_lost,
    updatedAt: row.updated_at,
  };
}

export function getPlayerStats(
  db: Database.Database,
  characterId: number,
): PlayerStats {
  const row = db
    .prepare(
      `SELECT character_id, kills, deaths, pvp_kills, pvp_deaths, battles_won, battles_lost, updated_at
       FROM player_stats WHERE character_id = ?`,
    )
    .get(characterId) as StatsRow | undefined;
  if (row) return toStats(row);
  return {
    characterId,
    kills: 0,
    deaths: 0,
    pvpKills: 0,
    pvpDeaths: 0,
    battlesWon: 0,
    battlesLost: 0,
    updatedAt: null,
  };
}

export function recordBattleStats(
  db: Database.Database,
  characterId: number,
  delta: PlayerStatsDelta,
  now: number = Date.now(),
): void {
  const kills = Math.max(0, Math.floor(delta.kills ?? 0));
  const deaths = Math.max(0, Math.floor(delta.deaths ?? 0));
  const pvpKills = Math.max(0, Math.floor(delta.pvpKills ?? 0));
  const pvpDeaths = Math.max(0, Math.floor(delta.pvpDeaths ?? 0));
  const battlesWon = Math.max(0, Math.floor(delta.battlesWon ?? 0));
  const battlesLost = Math.max(0, Math.floor(delta.battlesLost ?? 0));
  if (
    kills === 0 &&
    deaths === 0 &&
    pvpKills === 0 &&
    pvpDeaths === 0 &&
    battlesWon === 0 &&
    battlesLost === 0
  ) {
    return;
  }
  db.prepare(
    `INSERT INTO player_stats
       (character_id, kills, deaths, pvp_kills, pvp_deaths, battles_won, battles_lost, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       kills = kills + excluded.kills,
       deaths = deaths + excluded.deaths,
       pvp_kills = pvp_kills + excluded.pvp_kills,
       pvp_deaths = pvp_deaths + excluded.pvp_deaths,
       battles_won = battles_won + excluded.battles_won,
       battles_lost = battles_lost + excluded.battles_lost,
       updated_at = excluded.updated_at`,
  ).run(
    characterId,
    kills,
    deaths,
    pvpKills,
    pvpDeaths,
    battlesWon,
    battlesLost,
    new Date(now).toISOString(),
  );
}
