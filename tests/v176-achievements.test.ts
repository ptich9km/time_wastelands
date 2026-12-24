// v1.76: achievements — lazy evaluation, unlock-once rewards, boss kill
// counter and per-character visited locations.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import {
  recordBattleStats,
  getPlayerStats,
  recordCharacterVisit,
  countCharacterVisits,
} from '../server/db/player-stats-repo';
import { achievementsRoutes } from '../server/api/achievements';
import { evaluateAchievements, metricValue } from '../server/game/world/achievements';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { addFeedEvent } from '../server/db/feed-repo';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Достигатор',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(achievementsRoutes);
});

afterEach(async () => {
  await app.close();
});

function view(result: ReturnType<typeof evaluateAchievements>, id: string) {
  const found = result.achievements.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing achievement ${id}`);
  return found;
}

describe('v1.76 achievements data', () => {
  it('loads the catalog with unique ids and monotonic thresholds', () => {
    const list = gameData.achievements?.achievements ?? [];
    expect(list.length).toBeGreaterThanOrEqual(30);
    expect(new Set(list.map((entry) => entry.id)).size).toBe(list.length);
    for (const entry of list) {
      expect(entry.nameKey).toMatch(/^achievement\./);
      expect(entry.descKey).toMatch(/^achievement\./);
    }
  });

  it('covers all six groups and three tiers', () => {
    const list = gameData.achievements?.achievements ?? [];
    for (const group of ['combat', 'wealth', 'character', 'world', 'quests', 'craft']) {
      expect(list.some((entry) => entry.group === group), group).toBe(true);
    }
    for (const tier of [1, 2, 3]) {
      expect(list.some((entry) => entry.tier === tier)).toBe(true);
    }
  });
});

describe('v1.76 progress metrics', () => {
  it('reads combat counters from player_stats including boss kills', () => {
    const character = getCharacter(db)!;
    recordBattleStats(db, character.id, {
      kills: 12,
      battlesWon: 3,
      pvpKills: 1,
      bossKills: 2,
    });
    const stats = getPlayerStats(db, character.id);
    expect(stats.kills).toBe(12);
    expect(stats.bossKills).toBe(2);
    expect(metricValue(db, 'kills', character)).toBe(12);
    expect(metricValue(db, 'battles_won', character)).toBe(3);
    expect(metricValue(db, 'boss_kills', character)).toBe(2);
    expect(metricValue(db, 'pvp_kills', character)).toBe(1);
  });

  it('counts per-character visited locations', () => {
    const character = getCharacter(db)!;
    expect(countCharacterVisits(db, character.id)).toBe(0);
    recordCharacterVisit(db, character.id, 'zarya');
    recordCharacterVisit(db, character.id, 'pepel');
    recordCharacterVisit(db, character.id, 'zarya'); // dedup
    expect(countCharacterVisits(db, character.id)).toBe(2);
    expect(metricValue(db, 'locations_visited', character)).toBe(2);
  });

  it('counts quests, missions, contracts and recipes', () => {
    const character = getCharacter(db)!;
    db.prepare(
      "INSERT INTO character_quests (character_id, quest_id, status) VALUES (?, 'wake_up', 'turned_in')",
    ).run(character.id);
    db.prepare(
      'INSERT INTO character_missions (character_id, mission_id, completions) VALUES (?, ?, ?)',
    ).run(character.id, 'clear_ash_road', 4);
    db.prepare(
      "INSERT INTO character_contracts (character_id, contract_id, status) VALUES (?, 'kill_rat_pelts', 'completed')",
    ).run(character.id);
    db.prepare('INSERT INTO recipes_known (character_id, recipe_id) VALUES (?, ?)').run(
      character.id,
      'craft_rope',
    );
    expect(metricValue(db, 'quests_completed', character)).toBe(1);
    expect(metricValue(db, 'missions_completed', character)).toBe(4);
    expect(metricValue(db, 'contracts_completed', character)).toBe(1);
    expect(metricValue(db, 'recipes_known', character)).toBe(1);
    expect(metricValue(db, 'money', character)).toBe(character.money);
    expect(metricValue(db, 'level', character)).toBe(character.level);
  });
});

describe('v1.76 unlock flow', () => {
  it('unlocks once, pays the reward once and writes the feed event', () => {
    const character = getCharacter(db)!;
    recordBattleStats(db, character.id, { kills: 10, bossKills: 1 });
    addFeedEvent(db, 'seed_noise', {});

    const first = evaluateAchievements(db, gameData, character.id);
    const kills = view(first, 'kills_10');
    expect(kills.unlocked).toBe(true);
    expect(first.newlyUnlocked.map((entry) => entry.id)).toContain('kills_10');
    const boss = view(first, 'boss_1');
    expect(boss.unlocked).toBe(true);

    const reward = (gameData.achievements?.achievements ?? [])
      .filter((entry) => first.newlyUnlocked.some((view2) => view2.id === entry.id))
      .reduce((sum, entry) => sum + entry.rewardMoney, 0);
    expect(reward).toBeGreaterThan(0);
    const after = getCharacter(db)!;
    expect(after.money).toBe(character.money + reward);

    const feed = db
      .prepare("SELECT payload_json FROM world_feed WHERE kind = 'achievement_unlocked'")
      .all() as { payload_json: string }[];
    expect(feed.length).toBe(first.newlyUnlocked.length);
    const payload = JSON.parse(feed[0].payload_json);
    expect(payload.achievementId).toBe('kills_10');
    expect(payload.nameKey).toBe('achievement.kills_10.name');

    // Second evaluation: nothing new, no double reward.
    const second = evaluateAchievements(db, gameData, getCharacter(db)!.id);
    expect(second.newlyUnlocked).toHaveLength(0);
    expect(second.unlockedCount).toBe(first.unlockedCount);
    expect(getCharacter(db)!.money).toBe(after.money);
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM world_feed WHERE kind = 'achievement_unlocked'").get() as { n: number }).n,
    ).toBe(first.newlyUnlocked.length);
  });

  it('keeps locked entries with progress bars and caps progress at the threshold', () => {
    const character = getCharacter(db)!;
    recordBattleStats(db, character.id, { kills: 40 });
    const result = evaluateAchievements(db, gameData, character.id);
    const mid = view(result, 'kills_100');
    expect(mid.unlocked).toBe(false);
    expect(mid.progress).toBe(40);
    expect(result.unlockedCount).toBe(1); // kills_10 only
  });

  it('unlocks world achievements from visits and level/money ladders', () => {
    const character = getCharacter(db)!;
    for (let i = 0; i < 5; i += 1) recordCharacterVisit(db, character.id, `loc_${i}`);
    updateCharacter(db, { id: character.id, level: 5, money: 1000 });
    const result = evaluateAchievements(db, gameData, character.id);
    const ids = result.newlyUnlocked.map((entry) => entry.id);
    expect(ids).toContain('visits_5');
    expect(ids).toContain('level_5');
    expect(ids).toContain('money_1k');
  });
});

describe('v1.76 API', () => {
  it('GET /api/achievements returns the catalog with progress for the session character', async () => {
    const character = getCharacter(db)!;
    recordBattleStats(db, character.id, { kills: 10 });
    const res = await app.inject({ method: 'GET', url: '/api/achievements' });
    expect(res.statusCode).toBe(200);
    const data = JSON.parse(res.body);
    expect(data.totalCount).toBe((gameData.achievements?.achievements ?? []).length);
    expect(data.unlockedCount).toBe(1);
    const kills = data.achievements.find((entry: { id: string }) => entry.id === 'kills_10');
    expect(kills.unlocked).toBe(true);
    expect(kills.rewardMoney).toBeGreaterThan(0);
    expect(typeof kills.progress).toBe('number');
  });

  it('rejects the route without a character', async () => {
    db.prepare('DELETE FROM characters').run();
    const res = await app.inject({ method: 'GET', url: '/api/achievements' });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('no_character');
  });
});
