// v0.55: separate enlistment-office currency. Missions are the only source;
// it is intentionally not mixed with army tags, front tokens or money.

import type Database from 'better-sqlite3';
import { activeCharacterId } from '../../db/context';

export function getMissionTokens(db: Database.Database): number {
  const row = db
    .prepare('SELECT amount FROM character_mission_tokens WHERE character_id = ?')
    .get(activeCharacterId(db)) as { amount: number } | undefined;
  return row?.amount ?? 0;
}

export function addMissionTokens(db: Database.Database, amount: number): void {
  if (amount <= 0) return;
  db.prepare(
    `INSERT INTO character_mission_tokens (character_id, amount)
     VALUES (?, ?)
     ON CONFLICT(character_id) DO UPDATE SET
       amount = character_mission_tokens.amount + excluded.amount`,
  ).run(activeCharacterId(db), amount);
}

/** Spends tokens atomically; false when the character cannot afford it. */
export function spendMissionTokens(db: Database.Database, amount: number): boolean {
  if (amount <= 0) return true;
  return db.transaction((): boolean => {
    const current = getMissionTokens(db);
    if (current < amount) return false;
    db.prepare(
      'UPDATE character_mission_tokens SET amount = amount - ? WHERE character_id = ?',
    ).run(amount, activeCharacterId(db));
    return true;
  })();
}
