// v0.33: persistent simulated players (world_agents).

import type Database from 'better-sqlite3';

export type AgentArchetype = 'producer' | 'miner' | 'killer';

/** v1.72: social role used by the world simulation and the city siege. */
export type AgentRole = 'trader' | 'veteran' | 'guard' | 'civilian' | 'patrol';

export interface WorldAgent {
  id: number;
  nameKey: string;
  profession: string;
  archetype: AgentArchetype;
  role: AgentRole;
  level: number;
  xp: number;
  hp: number;
  hpMax: number;
  locationId: string;
  homeId: string;
  factionId: string | null;
  wealth: number;
  gearTier: number;
  aggression: number;
  stamina: number;
  deadAt: string | null;
  respawnAt: string | null;
  lastTickAt: string | null;
  outlawUntil: string | null;
}

interface AgentRow {
  id: number;
  name_key: string;
  profession: string;
  archetype: AgentArchetype;
  role: AgentRole;
  level: number;
  xp: number;
  hp: number;
  hp_max: number;
  location_id: string;
  home_id: string;
  faction_id: string | null;
  wealth: number;
  gear_tier: number;
  aggression: number;
  stamina: number;
  dead_at: string | null;
  respawn_at: string | null;
  last_tick_at: string | null;
  outlaw_until: string | null;
}

function toAgent(row: AgentRow): WorldAgent {
  return {
    id: row.id,
    nameKey: row.name_key,
    profession: row.profession,
    archetype: row.archetype,
    role: row.role ?? 'civilian',
    level: row.level,
    xp: row.xp,
    hp: row.hp,
    hpMax: row.hp_max,
    locationId: row.location_id,
    homeId: row.home_id,
    factionId: row.faction_id,
    wealth: row.wealth,
    gearTier: row.gear_tier,
    aggression: row.aggression,
    stamina: row.stamina,
    deadAt: row.dead_at,
    respawnAt: row.respawn_at,
    lastTickAt: row.last_tick_at,
    outlawUntil: row.outlaw_until ?? null,
  };
}

export function listAgents(db: Database.Database): WorldAgent[] {
  const rows = db
    .prepare('SELECT * FROM world_agents ORDER BY id')
    .all() as AgentRow[];
  return rows.map(toAgent);
}

export function listAliveAgentsInLocation(
  db: Database.Database,
  locationId: string,
): WorldAgent[] {
  const rows = db
    .prepare('SELECT * FROM world_agents WHERE location_id = ? AND dead_at IS NULL')
    .all(locationId) as AgentRow[];
  return rows.map(toAgent);
}

export function getAgent(db: Database.Database, id: number): WorldAgent | null {
  const row = db.prepare('SELECT * FROM world_agents WHERE id = ?').get(id) as
    | AgentRow
    | undefined;
  return row ? toAgent(row) : null;
}

export function insertAgent(
  db: Database.Database,
  agent: Omit<WorldAgent, 'id'>,
): number {
  const info = db
    .prepare(
      `INSERT INTO world_agents
         (name_key, profession, archetype, role, level, xp, hp, hp_max, location_id, home_id,
          faction_id, wealth, gear_tier, aggression, stamina, dead_at, respawn_at, last_tick_at,
          outlaw_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      agent.nameKey,
      agent.profession,
      agent.archetype,
      agent.role ?? 'civilian',
      agent.level,
      agent.xp,
      agent.hp,
      agent.hpMax,
      agent.locationId,
      agent.homeId,
      agent.factionId,
      agent.wealth,
      agent.gearTier,
      agent.aggression,
      agent.stamina,
      agent.deadAt,
      agent.respawnAt,
      agent.lastTickAt,
      agent.outlawUntil ?? null,
    );
  return Number(info.lastInsertRowid);
}

export function saveAgent(db: Database.Database, agent: WorldAgent): void {
  db.prepare(
    `UPDATE world_agents SET
       level = ?, xp = ?, hp = ?, hp_max = ?, location_id = ?, faction_id = ?,
       role = ?, wealth = ?, gear_tier = ?, aggression = ?, stamina = ?, dead_at = ?,
       respawn_at = ?, last_tick_at = ?, outlaw_until = ?
     WHERE id = ?`,
  ).run(
    agent.level,
    agent.xp,
    agent.hp,
    agent.hpMax,
    agent.locationId,
    agent.factionId,
    agent.role ?? 'civilian',
    agent.wealth,
    agent.gearTier,
    agent.aggression,
    agent.stamina,
    agent.deadAt,
    agent.respawnAt,
    agent.lastTickAt,
    agent.outlawUntil ?? null,
    agent.id,
  );
}
