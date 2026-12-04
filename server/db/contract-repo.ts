// v0.6-LAN3: repeatable contract board persistence.

import type Database from 'better-sqlite3';
import { activeCharacterId } from './context';

export interface CharacterContractRow {
  contractId: string;
  status: 'active' | 'completed';
  progress: number;
  acceptedAt: string;
  cooldownUntil: string | null;
  completedAt: string | null;
}

interface DbRow {
  contract_id: string;
  status: CharacterContractRow['status'];
  progress: number;
  accepted_at: string;
  cooldown_until: string | null;
  completed_at: string | null;
}

function toRow(row: DbRow): CharacterContractRow {
  return {
    contractId: row.contract_id,
    status: row.status,
    progress: row.progress,
    acceptedAt: row.accepted_at,
    cooldownUntil: row.cooldown_until,
    completedAt: row.completed_at,
  };
}

export function getContractRows(db: Database.Database): CharacterContractRow[] {
  return (
    db
      .prepare(
        `SELECT contract_id, status, progress, accepted_at, cooldown_until, completed_at
         FROM character_contracts WHERE character_id = ?`,
      )
      .all(activeCharacterId(db)) as DbRow[]
  ).map(toRow);
}

export function getContractRow(
  db: Database.Database,
  contractId: string,
): CharacterContractRow | null {
  const row = db
    .prepare(
      `SELECT contract_id, status, progress, accepted_at, cooldown_until, completed_at
       FROM character_contracts WHERE character_id = ? AND contract_id = ?`,
    )
    .get(activeCharacterId(db), contractId) as DbRow | undefined;
  return row ? toRow(row) : null;
}

export function getActiveContract(db: Database.Database): CharacterContractRow | null {
  const row = db
    .prepare(
      `SELECT contract_id, status, progress, accepted_at, cooldown_until, completed_at
       FROM character_contracts WHERE character_id = ? AND status = 'active'
       ORDER BY accepted_at DESC LIMIT 1`,
    )
    .get(activeCharacterId(db)) as DbRow | undefined;
  return row ? toRow(row) : null;
}

export function startContract(
  db: Database.Database,
  contractId: string,
  acceptedAt: string,
): void {
  db.prepare(
    `INSERT INTO character_contracts
     (character_id, contract_id, status, progress, accepted_at, cooldown_until, completed_at)
     VALUES (?, ?, 'active', 0, ?, NULL, NULL)
     ON CONFLICT(character_id, contract_id) DO UPDATE SET
       status = 'active', progress = 0, accepted_at = excluded.accepted_at,
       cooldown_until = NULL, completed_at = NULL`,
  ).run(activeCharacterId(db), contractId, acceptedAt);
}

export function setContractProgress(
  db: Database.Database,
  contractId: string,
  progress: number,
): void {
  db.prepare(
    `UPDATE character_contracts SET progress = ?
     WHERE character_id = ? AND contract_id = ? AND status = 'active'`,
  ).run(progress, activeCharacterId(db), contractId);
}

export function completeContract(
  db: Database.Database,
  contractId: string,
  cooldownUntil: string | null,
  completedAt: string,
): void {
  db.prepare(
    `UPDATE character_contracts
     SET status = 'completed', cooldown_until = ?, completed_at = ?
     WHERE character_id = ? AND contract_id = ?`,
  ).run(cooldownUntil, completedAt, activeCharacterId(db), contractId);
}
