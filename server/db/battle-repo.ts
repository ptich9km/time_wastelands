// Stage 5a: battle repository — serialization of BattleState into SQLite.
// state_json never contains the log; the log lives in battle_log (append-only).

import type Database from 'better-sqlite3';
import {
  BattleStateSchema,
  type BattleState,
  type BattleLogEntry,
  type BattleStatus,
} from '../game/battle/state';
import { initialZoneHp } from '../game/battle/formulas';
import type { BattleRewards, StoredBattleRewards } from '../game/battle/sync';
import { activeCharacterId } from './context';

function stateToJson(state: BattleState): string {
  const { log: _log, ...rest } = state;
  return JSON.stringify(rest);
}

interface SessionRow {
  id: string;
  state_json: string;
}

interface LogRow {
  round: number;
  actor: string;
  type: BattleLogEntry['type'];
  text: string;
  created_at: string;
}

const SELECT_LOG_SQL =
  'SELECT round, actor, type, text, created_at FROM battle_log WHERE battle_id = ? ORDER BY id';

function insertLogEntry(db: Database.Database, battleId: string, entry: BattleLogEntry): void {
  db.prepare(
    'INSERT INTO battle_log (battle_id, round, actor, type, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(battleId, entry.round, entry.actor, entry.type, entry.text, entry.createdAt);
}

export function createBattle(db: Database.Database, state: BattleState): void {
  const run = db.transaction(() => {
    db.prepare(
      'INSERT INTO battle_sessions (id, character_id, status, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      state.id,
      activeCharacterId(db),
      state.status,
      stateToJson(state),
      state.createdAt,
      state.updatedAt,
    );
    for (const entry of state.log) {
      insertLogEntry(db, state.id, entry);
    }
  });
  run();
}

// v0.2-A1: battles saved before zoneHp existed must still load. The zone HP
// is derived from hpMax (torso uses the saved current HP).
function backfillZoneHp(parsed: Record<string, unknown>): Record<string, unknown> {
  const participants = parsed.participants;
  if (!Array.isArray(participants)) return parsed;
  const migrated = participants.map((entry) => {
    if (!entry || typeof entry !== 'object' || 'zoneHp' in entry) return entry;
    const participant = entry as Record<string, unknown>;
    const hpMax = typeof participant.hpMax === 'number' ? participant.hpMax : 1;
    const hp = typeof participant.hp === 'number' ? participant.hp : hpMax;
    return { ...participant, zoneHp: initialZoneHp(hpMax, hp) };
  });
  return { ...parsed, participants: migrated };
}

function rowToState(db: Database.Database, row: SessionRow): BattleState {
  const parsed = JSON.parse(row.state_json) as Record<string, unknown>;
  const log = (db.prepare(SELECT_LOG_SQL).all(row.id) as LogRow[]).map((r) => ({
    round: r.round,
    actor: r.actor,
    type: r.type,
    text: r.text,
    createdAt: r.created_at,
  }));
  return BattleStateSchema.parse({ ...backfillZoneHp(parsed), log });
}

export function getBattle(db: Database.Database, id: string): BattleState | null {
  const row = db
    .prepare('SELECT id, state_json FROM battle_sessions WHERE id = ?')
    .get(id) as SessionRow | undefined;
  return row ? rowToState(db, row) : null;
}

// Updates state_json/updated_at; the log is append-only: only entries beyond
// the already-saved count are inserted (state.log = everything so far + new).
export function updateBattleState(db: Database.Database, state: BattleState): void {
  const run = db.transaction(() => {
    const saved = db
      .prepare('SELECT COUNT(*) AS c FROM battle_log WHERE battle_id = ?')
      .get(state.id) as { c: number };
    db.prepare(
      `UPDATE battle_sessions SET state_json = ?, status = ?, updated_at = ? WHERE id = ?`,
    ).run(stateToJson(state), state.status, state.updatedAt, state.id);
    for (const entry of state.log.slice(saved.c)) {
      insertLogEntry(db, state.id, entry);
    }
  });
  run();
}

export function appendLog(
  db: Database.Database,
  battleId: string,
  entries: BattleLogEntry[],
): void {
  const run = db.transaction(() => {
    for (const entry of entries) {
      insertLogEntry(db, battleId, entry);
    }
  });
  run();
}

export function getActiveBattleForCharacter(db: Database.Database): BattleState | null {
  const row = db
    .prepare(
      "SELECT id, state_json FROM battle_sessions WHERE character_id = ? AND status = 'active'",
    )
    .get(activeCharacterId(db)) as SessionRow | undefined;
  return row ? rowToState(db, row) : null;
}

/** v0.6-LAN: every active battle, used for location presence and join checks. */
export function listActiveBattles(db: Database.Database): BattleState[] {
  const rows = db
    .prepare("SELECT id, state_json FROM battle_sessions WHERE status = 'active'")
    .all() as SessionRow[];
  return rows.map((row) => rowToState(db, row));
}

export function listActiveBattlesInLocation(
  db: Database.Database,
  locationId: string,
): BattleState[] {
  return listActiveBattles(db).filter((state) => state.context.locationId === locationId);
}

export function getActiveBattleInLocation(
  db: Database.Database,
  locationId: string,
): BattleState | null {
  return listActiveBattlesInLocation(db, locationId)[0] ?? null;
}

/** True when the character is the host or a joined participant of an active fight. */
export function getActiveBattleForParticipant(
  db: Database.Database,
  characterId: number,
): BattleState | null {
  const refId = String(characterId);
  return listActiveBattles(db).find((state) =>
    state.participants.some(
      (participant) => participant.kind === 'player' && participant.refId === refId,
    ),
  ) ?? null;
}

export function markFinished(
  db: Database.Database,
  id: string,
  result: Exclude<BattleStatus, 'active'>,
): void {
  const run = db.transaction(() => {
    const row = db
      .prepare('SELECT state_json FROM battle_sessions WHERE id = ?')
      .get(id) as { state_json: string } | undefined;
    if (!row) return;
    const parsed = JSON.parse(row.state_json) as Record<string, unknown>;
    parsed.status = result;
    parsed.result = result;
    parsed.phase = 'finished';
    db.prepare(
      `UPDATE battle_sessions SET status = ?, state_json = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(result, JSON.stringify(parsed), id);
  });
  run();
}

export interface BattleSyncStatus {
  syncedAt: string | null;
  /** Host rewards for old callers; per-character map is authoritative. */
  rewards: BattleRewards | null;
  rewardsByCharacterId: Record<string, BattleRewards>;
}

interface SyncRow {
  synced_at: string | null;
  rewards_json: string | null;
}

export function getSyncStatus(db: Database.Database, id: string): BattleSyncStatus | null {
  const row = db
    .prepare('SELECT synced_at, rewards_json FROM battle_sessions WHERE id = ?')
    .get(id) as SyncRow | undefined;
  if (!row) return null;
  let rewards: BattleRewards | null = null;
  let rewardsByCharacterId: Record<string, BattleRewards> = {};
  if (row.rewards_json) {
    try {
      const parsed = JSON.parse(row.rewards_json) as
        | BattleRewards
        | StoredBattleRewards;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'byCharacterId' in parsed &&
        parsed.byCharacterId
      ) {
        rewardsByCharacterId = parsed.byCharacterId;
        rewards =
          rewardsByCharacterId[String(parsed.hostCharacterId)] ??
          Object.values(rewardsByCharacterId)[0] ??
          null;
      } else {
        rewards = parsed as BattleRewards;
      }
    } catch {
      rewards = null;
    }
  }
  return { syncedAt: row.synced_at, rewards, rewardsByCharacterId };
}

export function markSynced(
  db: Database.Database,
  id: string,
  rewards: StoredBattleRewards,
): void {
  db.prepare(
    `UPDATE battle_sessions SET synced_at = ?, rewards_json = ? WHERE id = ?`,
  ).run(new Date().toISOString(), JSON.stringify(rewards), id);
}
