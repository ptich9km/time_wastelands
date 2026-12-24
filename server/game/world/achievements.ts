// v1.76: lazy achievement evaluation. Progress is computed from the already
// persisted counters (player_stats, character rows, quest/mission/contract
// completions, recipes_known, character_visits); crossing a threshold
// unlocks the achievement once and pays its money reward inside the same
// transaction. Called from GET /api/achievements and the chronicle poll.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Achievement, AchievementMetric } from '../../schemas/achievements';
import { getPlayerStats, countCharacterVisits } from '../../db/player-stats-repo';
import { addFeedEvent } from '../../db/feed-repo';

interface CharacterRow {
  id: number;
  name: string;
  level: number;
  money: number;
  location_id: string;
}

function loadCharacter(db: Database.Database, characterId: number): CharacterRow | null {
  return (
    (db
      .prepare('SELECT id, name, level, money, location_id FROM characters WHERE id = ?')
      .get(characterId) as CharacterRow | undefined) ?? null
  );
}

function countRows(db: Database.Database, sql: string, characterId: number): number {
  const row = db.prepare(sql).get(characterId) as { n: number };
  return row.n;
}

function sumColumn(db: Database.Database, sql: string, characterId: number): number {
  const row = db.prepare(sql).get(characterId) as { total: number | null };
  return row.total ?? 0;
}

/** Current value of one achievement metric for the character. */
export function metricValue(db: Database.Database, metric: AchievementMetric, character: CharacterRow): number {
  switch (metric) {
    case 'kills':
      return getPlayerStats(db, character.id).kills;
    case 'battles_won':
      return getPlayerStats(db, character.id).battlesWon;
    case 'boss_kills':
      return getPlayerStats(db, character.id).bossKills;
    case 'pvp_kills':
      return getPlayerStats(db, character.id).pvpKills;
    case 'money':
      return character.money;
    case 'level':
      return character.level;
    case 'locations_visited':
      return countCharacterVisits(db, character.id);
    case 'quests_completed':
      return countRows(
        db,
        "SELECT COUNT(*) AS n FROM character_quests WHERE character_id = ? AND status = 'turned_in'",
        character.id,
      );
    case 'missions_completed':
      return sumColumn(
        db,
        'SELECT SUM(completions) AS total FROM character_missions WHERE character_id = ?',
        character.id,
      );
    case 'contracts_completed':
      return countRows(
        db,
        "SELECT COUNT(*) AS n FROM character_contracts WHERE character_id = ? AND status = 'completed'",
        character.id,
      );
    case 'recipes_known':
      return countRows(db, 'SELECT COUNT(*) AS n FROM recipes_known WHERE character_id = ?', character.id);
    default:
      return 0;
  }
}

export interface AchievementView {
  id: string;
  group: string;
  tier: number;
  metric: AchievementMetric;
  threshold: number;
  rewardMoney: number;
  nameKey: string;
  descKey: string;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface AchievementsResult {
  achievements: AchievementView[];
  unlockedCount: number;
  totalCount: number;
  /** Newly unlocked by THIS evaluation call (the client toasts them). */
  newlyUnlocked: AchievementView[];
}

/**
 * Evaluate every achievement for the character. Unlocks (and their rewards)
 * happen inside one transaction; the returned views always carry the current
 * progress so the client can render bars for locked entries.
 */
export function evaluateAchievements(
  db: Database.Database,
  gameData: GameData,
  characterId: number,
): AchievementsResult {
  const catalog = gameData.achievements?.achievements ?? [];
  const character = loadCharacter(db, characterId);
  if (catalog.length === 0 || !character) {
    return { achievements: [], unlockedCount: 0, totalCount: catalog.length, newlyUnlocked: [] };
  }

  const unlockedRows = db
    .prepare('SELECT achievement_id, unlocked_at FROM character_achievements WHERE character_id = ?')
    .all(characterId) as { achievement_id: string; unlocked_at: string }[];
  const unlockedAt = new Map(unlockedRows.map((row) => [row.achievement_id, row.unlocked_at]));

  // Cache per-metric values: the ladder reuses each metric several times.
  const values = new Map<AchievementMetric, number>();

  const views: AchievementView[] = [];
  const pending: Achievement[] = [];
  for (const achievement of catalog) {
    if (!values.has(achievement.metric)) {
      values.set(achievement.metric, metricValue(db, achievement.metric, character));
    }
    const progress = Math.min(values.get(achievement.metric) ?? 0, achievement.threshold);
    const at = unlockedAt.get(achievement.id) ?? null;
    views.push({
      id: achievement.id,
      group: achievement.group,
      tier: achievement.tier,
      metric: achievement.metric,
      threshold: achievement.threshold,
      rewardMoney: achievement.rewardMoney,
      nameKey: achievement.nameKey,
      descKey: achievement.descKey,
      progress,
      unlocked: at !== null,
      unlockedAt: at,
    });
    if (at === null && progress >= achievement.threshold) pending.push(achievement);
  }

  let newlyUnlocked = views.filter((view) => pending.some((entry) => entry.id === view.id));
  if (pending.length > 0) {
    db.transaction(() => {
      for (const achievement of pending) {
        db.prepare(
          `INSERT INTO character_achievements (character_id, achievement_id, unlocked_at)
           VALUES (?, ?, datetime('now'))
           ON CONFLICT(character_id, achievement_id) DO NOTHING`,
        ).run(characterId, achievement.id);
        if (achievement.rewardMoney > 0) {
          db.prepare('UPDATE characters SET money = money + ? WHERE id = ?').run(
            achievement.rewardMoney,
            characterId,
          );
        }
        addFeedEvent(db, 'achievement_unlocked', {
          characterId,
          characterName: character.name,
          achievementId: achievement.id,
          nameKey: achievement.nameKey,
          reward: achievement.rewardMoney,
        });
        const view = newlyUnlocked.find((entry) => entry.id === achievement.id);
        if (view) {
          view.unlocked = true;
          view.unlockedAt = new Date().toISOString();
        }
      }
    })();
    // Reload the paid reward state so the response shows the new balance
    // through the normal character payload; the views already flipped.
    newlyUnlocked = views.filter((view) => pending.some((entry) => entry.id === view.id));
  }

  return {
    achievements: views,
    unlockedCount: views.filter((view) => view.unlocked).length,
    totalCount: views.length,
    newlyUnlocked,
  };
}
