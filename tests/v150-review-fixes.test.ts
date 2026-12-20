// v1.50 reviewer follow-up: choice-quest abandon guard, agent XP threshold,
// stat-point migration for existing saves and unique set names.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getKnownRecipeIds } from '../server/db/craft-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { abandonQuest, startQuest } from '../server/game/entities/quest';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { ensureAgentTick, AGENT_TICK_MS } from '../server/game/world/agents';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const dicts = loadI18n(DATA_DIR);
setI18n(dicts);

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Ревью',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
});

afterEach(() => {
  db.close();
});

describe('v1.50 review fixes', () => {
  it('does not allow abandoning a branching recipe quest to farm both branches', () => {
    const character = getCharacter(db)!;
    const quests = gameData.quests.quests;
    db.prepare(
      `INSERT INTO character_quests (character_id, quest_id, status, progress_json)
       VALUES (?, 'workshop_basics', 'turned_in', '[]')`,
    ).run(character.id);
    const started = startQuest(db, character, 'workshop_weapon', quests, {
      choiceId: 'bone_pistol',
    });
    expect(started.ok).toBe(true);
    expect(getKnownRecipeIds(db).has('craft_bone_pistol')).toBe(true);
    expect(abandonQuest(db, 'workshop_weapon', quests)).toEqual({
      ok: false,
      error: 'not_abandonable',
    });
    const retry = startQuest(db, getCharacter(db)!, 'workshop_weapon', quests, {
      choiceId: 'pipe_carbine',
    });
    expect(retry.ok).toBe(false);
    expect(getKnownRecipeIds(db).has('craft_pipe_carbine')).toBe(false);
  });

  it('keeps agent XP non-negative when a miner levels up at the 250*level threshold', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.9);
    const agents = listAgents(db);
    const miner = agents.find((agent) => agent.archetype === 'miner')!;
    const mine = 'billy_bounce_mine';
    miner.locationId = mine;
    miner.xp = 250 * miner.level;
    saveAgent(db, miner);
    const beforeLevel = miner.level;
    // rng 0 wins the simulated fight; the old code subtracted 600*level and
    // pushed XP negative.
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, () => 0);
    const after = listAgents(db).find((agent) => agent.id === miner.id)!;
    expect(after.level).toBeGreaterThanOrEqual(beforeLevel);
    expect(after.xp).toBeGreaterThanOrEqual(0);
  });

  it('rolls back the v1.49 7-per-level stat grant once for existing saves', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-v150-'));
    const file = path.join(dir, 'migrate.db');
    try {
      const first = openDb(file);
      createCharacter(first, {
        name: 'Старый',
        startLocationId: 'zarya',
        items: gameData.items.items,
        newGame: true,
      });
      updateCharacter(first, { id: 1, level: 10, stat_points: 7 * 9 });
      first
        .prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('stat_points_v149_migrated', '1')")
        .run();
      first
        .prepare("DELETE FROM meta WHERE key = 'stat_points_v149_rolled_back'")
        .run();
      first
        .prepare("DELETE FROM meta WHERE key = 'stat_points_v152_migrated'")
        .run();
      first.close();

      const second = openDb(file);
      const migrated = getCharacter(second, 1)!;
      // Rollback removes the v1.49 top-up, then the v1.52 migration tops the
      // character up to creation + 6 per gained level (level 10 -> 66 total;
      // stats sum 12, so 54 free points).
      expect(migrated.stat_points).toBe(54);
      // Reopening does not grant the top-up again.
      second.prepare('UPDATE characters SET stat_points = 999 WHERE id = 1').run();
      second.close();
      const third = openDb(file);
      expect(getCharacter(third, 1)!.stat_points).toBe(999);
      third.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('does not grant a stat top-up on fresh saves', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-v152-'));
    const file = path.join(dir, 'fresh.db');
    try {
      const first = openDb(file);
      createCharacter(first, {
        name: 'Новый',
        startLocationId: 'zarya',
        items: gameData.items.items,
        newGame: true,
      });
      updateCharacter(first, { id: 1, level: 10, stat_points: 0 });
      first.close();
      const second = openDb(file);
      expect(getCharacter(second, 1)!.stat_points).toBe(0);
      const flag = second
        .prepare("SELECT value FROM meta WHERE key = 'stat_points_v149_migrated'")
        .get();
      expect(flag).toBeUndefined();
      second.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps all armor set display names unique in both languages', () => {
    for (const dict of [dicts.ru, dicts.en]) {
      const names = new Map<string, string>();
      for (const [key, value] of Object.entries(dict)) {
        if (!key.startsWith('armor_set.') || !key.endsWith('.name')) continue;
        expect(names.has(value), `${key} duplicates ${names.get(value)}: ${value}`).toBe(false);
        names.set(value, key);
      }
    }
  });
});
