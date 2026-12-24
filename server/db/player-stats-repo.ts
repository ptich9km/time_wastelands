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
  /** v1.76: defeated mobs tagged boss_candidate; feeds achievements. */
  bossKills: number;
  updatedAt: string | null;
}

export interface PlayerStatsDelta {
  kills?: number;
  deaths?: number;
  pvpKills?: number;
  pvpDeaths?: number;
  battlesWon?: number;
  battlesLost?: number;
  bossKills?: number;
}

interface StatsRow {
  character_id: number;
  kills: number;
  deaths: number;
  pvp_kills: number;
  pvp_deaths: number;
  battles_won: number;
  battles_lost: number;
  boss_kills: number;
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
    bossKills: row.boss_kills ?? 0,
    updatedAt: row.updated_at,
  };
}

export function getPlayerStats(
  db: Database.Database,
  characterId: number,
): PlayerStats {
  const row = db
    .prepare(
      `SELECT character_id, kills, deaths, pvp_kills, pvp_deaths, battles_won, battles_lost, boss_kills, updated_at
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
    bossKills: 0,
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
  const bossKills = Math.max(0, Math.floor(delta.bossKills ?? 0));
  if (
    kills === 0 &&
    deaths === 0 &&
    pvpKills === 0 &&
    pvpDeaths === 0 &&
    battlesWon === 0 &&
    battlesLost === 0 &&
    bossKills === 0
  ) {
    return;
  }
  db.prepare(
    `INSERT INTO player_stats
       (character_id, kills, deaths, pvp_kills, pvp_deaths, battles_won, battles_lost, boss_kills, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       kills = kills + excluded.kills,
       deaths = deaths + excluded.deaths,
       pvp_kills = pvp_kills + excluded.pvp_kills,
       pvp_deaths = pvp_deaths + excluded.pvp_deaths,
       battles_won = battles_won + excluded.battles_won,
       battles_lost = battles_lost + excluded.battles_lost,
       boss_kills = boss_kills + excluded.boss_kills,
       updated_at = excluded.updated_at`,
  ).run(
    characterId,
    kills,
    deaths,
    pvpKills,
    pvpDeaths,
    battlesWon,
    battlesLost,
    bossKills,
    new Date(now).toISOString(),
  );
}

// v1.76: per-character visited locations for the world achievements.
export function recordCharacterVisit(db: Database.Database, characterId: number, locationId: string): void {
  db.prepare(
    `INSERT INTO character_visits (character_id, location_id, visited_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(character_id, location_id) DO NOTHING`,
  ).run(characterId, locationId);
}

export function countCharacterVisits(db: Database.Database, characterId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM character_visits WHERE character_id = ?')
    .get(characterId) as { n: number };
  return row.n;
}
