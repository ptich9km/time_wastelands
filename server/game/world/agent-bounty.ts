// v1.19: guild bounty hunters. High host heat makes the Assassins' Guild post
// a contract on the character; a named killer bot is dispatched to the
// character's location, attacks on sight and pays a reward when defeated.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import { getAgent, listAgents, saveAgent, type WorldAgent } from '../../db/agent-repo';
import { addFeedEvent } from '../../db/feed-repo';
import { isSafeZoneLocation } from './safe-zone';
import { BOUNTY_HEAT_THRESHOLD, getHostHeat } from './agent-heat';
import { recordMetricEvent } from './agent-metrics';

export const BOUNTY_GUILD_ID = 'assassins_guild';
export const BOUNTY_DURATION_MS = 2 * 60 * 60 * 1000;

export interface AgentBountyRow {
  id: number;
  characterId: number;
  agentId: number;
  guildId: string;
  reward: number;
  status: 'active' | 'killed' | 'expired' | 'failed';
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

interface BountyDbRow {
  id: number;
  character_id: number;
  agent_id: number;
  guild_id: string;
  reward: number;
  status: string;
  created_at: string;
  expires_at: string;
  resolved_at: string | null;
}

function toBounty(row: BountyDbRow): AgentBountyRow {
  return {
    id: row.id,
    characterId: row.character_id,
    agentId: row.agent_id,
    guildId: row.guild_id,
    reward: row.reward,
    status: row.status as AgentBountyRow['status'],
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    resolvedAt: row.resolved_at,
  };
}

/** Lazily expires overdue contracts. */
export function expireBounties(
  db: Database.Database,
  now: number = Date.now(),
): number {
  const iso = new Date(now).toISOString();
  return db
    .prepare(
      `UPDATE agent_bounties
       SET status = 'expired', resolved_at = ?
       WHERE status = 'active' AND expires_at <= ?`,
    )
    .run(iso, iso).changes;
}

export function getActiveBounty(
  db: Database.Database,
  characterId: number,
  now: number = Date.now(),
): AgentBountyRow | null {
  expireBounties(db, now);
  const row = db
    .prepare(
      `SELECT * FROM agent_bounties
       WHERE character_id = ? AND status = 'active' AND expires_at > ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(characterId, new Date(now).toISOString()) as BountyDbRow | undefined;
  return row ? toBounty(row) : null;
}

export function getActiveBountyForAgent(
  db: Database.Database,
  characterId: number,
  agentId: number,
  now: number = Date.now(),
): AgentBountyRow | null {
  expireBounties(db, now);
  const row = db
    .prepare(
      `SELECT * FROM agent_bounties
       WHERE character_id = ? AND agent_id = ? AND status = 'active' AND expires_at > ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(characterId, agentId, new Date(now).toISOString()) as BountyDbRow | undefined;
  return row ? toBounty(row) : null;
}

export function isBountyHunterFor(
  db: Database.Database,
  agentId: number,
  characterId: number,
  now: number = Date.now(),
): boolean {
  return getActiveBountyForAgent(db, characterId, agentId, now) !== null;
}

/**
 * Issues one active guild contract when heat crosses the threshold. The
 * chosen killer is moved to the character's non-safe location and prioritized
 * by the ambush roll. Returns the new row or null if nothing was issued.
 */
export function issueGuildBountyIfNeeded(
  db: Database.Database,
  gameData: GameData,
  character: Pick<Character, 'id' | 'name' | 'level' | 'location_id'>,
  now: number = Date.now(),
): AgentBountyRow | null {
  expireBounties(db, now);
  if (getActiveBounty(db, character.id, now)) return null;
  if (isSafeZoneLocation(gameData, character.location_id)) return null;
  const heat = getHostHeat(db, character.id, now).value;
  if (heat < BOUNTY_HEAT_THRESHOLD) return null;

  const activeAgentIds = new Set(
    (db
      .prepare(
        `SELECT agent_id FROM agent_bounties
         WHERE status = 'active' AND expires_at > ?`,
      )
      .all(new Date(now).toISOString()) as { agent_id: number }[]).map(
      (row) => row.agent_id,
    ),
  );
  const candidates = listAgents(db).filter(
    (agent) =>
      agent.archetype === 'killer' &&
      agent.deadAt === null &&
      !activeAgentIds.has(agent.id),
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const sameA = a.locationId === character.location_id ? 0 : 1;
    const sameB = b.locationId === character.location_id ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    if (a.level !== b.level) return b.level - a.level;
    return a.id - b.id;
  });
  const hunter: WorldAgent = candidates[0]!;
  hunter.locationId = character.location_id;
  hunter.aggression = 100;
  saveAgent(db, hunter);

  const reward = Math.max(50, Math.round(100 + character.level * 40 + heat * 3));
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + BOUNTY_DURATION_MS).toISOString();
  const info = db
    .prepare(
      `INSERT INTO agent_bounties
         (character_id, agent_id, guild_id, reward, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)`,
    )
    .run(character.id, hunter.id, BOUNTY_GUILD_ID, reward, createdAt, expiresAt);
  const id = Number(info.lastInsertRowid);
  addFeedEvent(db, 'bounty_issued', {
    characterId: character.id,
    characterName: character.name,
    hunterNameKey: hunter.nameKey,
    reward,
    guildId: BOUNTY_GUILD_ID,
    guildNameKey: `faction.${BOUNTY_GUILD_ID}.name`,
    locationId: character.location_id,
    locationNameKey: `location.${character.location_id}.name`,
  });
  recordMetricEvent(db, 'bounty_issued', now);
  const row = db.prepare('SELECT * FROM agent_bounties WHERE id = ?').get(id) as
    | BountyDbRow
    | undefined;
  return row ? toBounty(row) : null;
}

/** Marks an active contract as fulfilled when the player defeats the hunter. */
export function resolveBountyKilled(
  db: Database.Database,
  characterId: number,
  agentId: number,
  now: number = Date.now(),
  characterName?: string,
): AgentBountyRow | null {
  const active = getActiveBountyForAgent(db, characterId, agentId, now);
  if (!active) return null;
  db.prepare(
    `UPDATE agent_bounties SET status = 'killed', resolved_at = ? WHERE id = ?`,
  ).run(new Date(now).toISOString(), active.id);
  const hunter = getAgent(db, agentId);
  addFeedEvent(db, 'bounty_killed', {
    characterId,
    characterName: characterName ?? '',
    hunterNameKey: hunter?.nameKey ?? `agent.${agentId}.name`,
    reward: active.reward,
    guildId: active.guildId,
    guildNameKey: `faction.${active.guildId}.name`,
    locationId: hunter?.locationId ?? null,
    locationNameKey: hunter ? `location.${hunter.locationId}.name` : null,
  });
  recordMetricEvent(db, 'bounty_killed', now);
  return active;
}
