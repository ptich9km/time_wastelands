// v0.5: per-character faction reputation and repeatable faction contracts.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';
import {
  applyStandingDelta,
  clampStanding,
  progressFromDisplayStanding,
  STANDING_MAX,
  STANDING_MIN,
} from '../game/entities/standing';

export const REPUTATION_MIN = STANDING_MIN;
export const REPUTATION_MAX = STANDING_MAX;

function clampReputation(value: number): number {
  return clampStanding(value);
}

export interface ContractRow {
  factionId: string;
  progress: number;
  completed: number;
}

export function getReputation(db: Database.Database, factionId: string): number {
  const row = db
    .prepare('SELECT value FROM character_reputation WHERE character_id = ? AND faction_id = ?')
    .get(activeCharacterId(db), factionId) as { value: number } | undefined;
  return clampReputation(row?.value ?? 0);
}

export function getReputationMap(db: Database.Database): Record<string, number> {
  const rows = db
    .prepare('SELECT faction_id, value FROM character_reputation WHERE character_id = ?')
    .all(activeCharacterId(db)) as Array<{ faction_id: string; value: number }>;
  const out: Record<string, number> = {};
  for (const row of rows) out[row.faction_id] = clampReputation(row.value);
  return out;
}

export function setReputation(
  db: Database.Database,
  factionId: string,
  value: number,
): number {
  const next = clampReputation(value);
  const progress = progressFromDisplayStanding(next, factionId);
  db.prepare(
    `INSERT INTO character_reputation (character_id, faction_id, value, progress)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(character_id, faction_id)
     DO UPDATE SET value = excluded.value, progress = excluded.progress`,
  ).run(activeCharacterId(db), factionId, next, progress);
  return next;
}

export function getReputationProgress(db: Database.Database, factionId: string): number {
  const row = db
    .prepare(
      'SELECT value, progress FROM character_reputation WHERE character_id = ? AND faction_id = ?',
    )
    .get(activeCharacterId(db), factionId) as
    | { value: number; progress: number }
    | undefined;
  if (!row) return 0;
  const value = clampReputation(row.value);
  return Number.isFinite(row.progress) && (row.progress !== 0 || value === 0)
    ? row.progress
    : progressFromDisplayStanding(value, factionId);
}

export function addReputation(db: Database.Database, factionId: string, delta: number): number {
  const current = getReputation(db, factionId);
  const progress = getReputationProgress(db, factionId);
  const next = applyStandingDelta(factionId, { value: current, progress }, delta);
  db.prepare(
    `INSERT INTO character_reputation (character_id, faction_id, value, progress)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(character_id, faction_id)
     DO UPDATE SET value = excluded.value, progress = excluded.progress`,
  ).run(activeCharacterId(db), factionId, next.value, next.progress);
  return next.value;
}

/**
 * v0.6 Spec-15: repair work only lifts a negative standing back towards zero.
 * The caller passes the restorative amount; the result never exceeds 0.
 */
export function repairReputation(
  db: Database.Database,
  factionId: string,
  amount: number,
): number {
  const current = getReputation(db, factionId);
  if (current >= 0) return current;
  return setReputation(db, factionId, Math.min(0, current + Math.max(0, amount)));
}

export interface GuildReputationRow {
  guildId: string;
  reputation: number;
}

export function getGuildReputations(
  db: Database.Database,
  guildIds: readonly string[],
): GuildReputationRow[] {
  const map = getReputationMap(db);
  return guildIds.map((guildId) => ({
    guildId,
    reputation: map[guildId] ?? 0,
  }));
}

export function getContract(db: Database.Database, factionId: string): ContractRow {
  const row = db
    .prepare(
      `SELECT progress, completed FROM character_faction_contracts
       WHERE character_id = ? AND faction_id = ?`,
    )
    .get(activeCharacterId(db), factionId) as { progress: number; completed: number } | undefined;
  return { factionId, progress: row?.progress ?? 0, completed: row?.completed ?? 0 };
}

export function setContract(
  db: Database.Database,
  factionId: string,
  progress: number,
  completed: number,
): void {
  db.prepare(
    `INSERT INTO character_faction_contracts (character_id, faction_id, progress, completed)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(character_id, faction_id)
     DO UPDATE SET progress = excluded.progress, completed = excluded.completed`,
  ).run(activeCharacterId(db), factionId, progress, completed);
}

export function getMembership(db: Database.Database): string | null {
  const row = db
    .prepare('SELECT faction_id FROM characters WHERE id = ?')
    .get(activeCharacterId(db)) as { faction_id: string | null } | undefined;
  return row?.faction_id ?? null;
}

export function setMembership(db: Database.Database, factionId: string | null): void {
  db.prepare('UPDATE characters SET faction_id = ? WHERE id = ?')
    .run(factionId, activeCharacterId(db));
}

export function getGuildMembershipIds(db: Database.Database): string[] {
  const rows = db
    .prepare('SELECT guild_id FROM character_guild_memberships WHERE character_id = ? ORDER BY guild_id')
    .all(activeCharacterId(db)) as Array<{ guild_id: string }>;
  return rows.map((row) => row.guild_id);
}

export function isGuildMember(db: Database.Database, guildId: string): boolean {
  const row = db
    .prepare(
      'SELECT 1 AS found FROM character_guild_memberships WHERE character_id = ? AND guild_id = ?',
    )
    .get(activeCharacterId(db), guildId) as { found: number } | undefined;
  return row !== undefined;
}

export function addGuildMembership(db: Database.Database, guildId: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO character_guild_memberships (character_id, guild_id)
     VALUES (?, ?)`,
  ).run(activeCharacterId(db), guildId);
}
