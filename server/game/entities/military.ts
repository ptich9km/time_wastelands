// v0.6: enlistment-office rank ladder. Ranks are derived from mission
// completions, and each reached rank grants its configured perk automatically.
// The ladder is data-driven; no rank points column is needed.

import type Database from 'better-sqlite3';
import type { MilitaryRank } from '../../schemas/military-ranks';
import { activeCharacterId } from '../../db/context';
import { getMissionCompletions } from './mission';

export interface MilitaryState {
  totalMissions: number;
  rank: MilitaryRank | null;
  next: MilitaryRank | null;
  ranks: MilitaryRank[];
}

export function getMilitaryState(
  db: Database.Database,
  ranks: MilitaryRank[],
): MilitaryState {
  const totalMissions = [...getMissionCompletions(db).values()].reduce(
    (sum, count) => sum + count,
    0,
  );
  const sorted = [...ranks].sort((a, b) => a.rank - b.rank);
  const earned = sorted.filter(
    (entry) => entry.requiredMissions <= totalMissions,
  );
  const next = sorted.find((entry) => entry.requiredMissions > totalMissions) ?? null;
  return {
    totalMissions,
    rank: earned[earned.length - 1] ?? null,
    next,
    ranks: sorted,
  };
}

/**
 * Grants every rank perk the character has earned. Idempotent: `character_perks`
 * has a composite primary key, so a repeated call cannot duplicate the bonus.
 */
export function syncMilitaryRanks(
  db: Database.Database,
  ranks: MilitaryRank[],
): MilitaryState {
  const state = getMilitaryState(db, ranks);
  const characterId = activeCharacterId(db);
  if (characterId) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (?, ?)',
    );
    for (const rank of state.ranks) {
      if (rank.requiredMissions <= state.totalMissions) {
        insert.run(characterId, rank.perkId);
      }
    }
  }
  return state;
}
