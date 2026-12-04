// v0.6 Spec-15: shared profession rank ladder. The rank is derived from
// points, never stored as a separate column.

import type Database from 'better-sqlite3';
import type { ProfessionRank, ProfessionRanksFile } from '../../schemas/profession-ranks';
import {
  addProfessionPoints,
  getProfessionPoints,
} from '../../db/profession-rank-repo';

export interface ProfessionRankView {
  rank: number;
  points: number;
  nextRankPoints: number | null;
  titleKey: string;
  contractMoneyMult: number;
}

export function sortedRanks(ranks: ProfessionRank[]): ProfessionRank[] {
  return [...ranks].sort((a, b) => a.rank - b.rank);
}

export function rankForPoints(points: number, ranks: ProfessionRank[]): ProfessionRank {
  const sorted = sortedRanks(ranks);
  if (sorted.length === 0) {
    return {
      rank: 1,
      points: 0,
      titleKey: 'profession.rank.1',
      contractMoneyMult: 1,
    };
  }
  const capped = Math.max(0, points);
  let current = sorted[0];
  for (const rank of sorted) {
    if (capped >= rank.points) current = rank;
    else break;
  }
  return current;
}

export function nextRankForPoints(
  points: number,
  ranks: ProfessionRank[],
): ProfessionRank | null {
  const sorted = sortedRanks(ranks);
  return sorted.find((rank) => rank.points > points) ?? null;
}

export function maxProfessionPoints(ranks: ProfessionRank[]): number {
  return sortedRanks(ranks).reduce((max, rank) => Math.max(max, rank.points), 0);
}

export function getProfessionRankView(
  db: Database.Database,
  professionId: string | null,
  file: ProfessionRanksFile,
): ProfessionRankView | null {
  if (!professionId) return null;
  const points = getProfessionPoints(db, professionId);
  const current = rankForPoints(points, file.ranks);
  const next = nextRankForPoints(points, file.ranks);
  return {
    rank: current.rank,
    points,
    nextRankPoints: next?.points ?? null,
    titleKey: current.titleKey,
    contractMoneyMult: current.contractMoneyMult,
  };
}

export function grantProfessionPoints(
  db: Database.Database,
  professionId: string,
  delta: number,
  file: ProfessionRanksFile,
): { points: number; rank: ProfessionRank; rankUp: boolean } {
  if (file.ranks.length === 0) {
    return {
      points: 0,
      rank: {
        rank: 1,
        points: 0,
        titleKey: 'profession.rank.1',
        contractMoneyMult: 1,
      },
      rankUp: false,
    };
  }
  const before = rankForPoints(getProfessionPoints(db, professionId), file.ranks);
  const points = addProfessionPoints(
    db,
    professionId,
    delta,
    maxProfessionPoints(file.ranks),
  );
  const after = rankForPoints(points, file.ranks);
  return { points, rank: after, rankUp: after.rank > before.rank };
}
