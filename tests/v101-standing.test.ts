// v1.02: X4-inspired faction standing progression with the new cap 40.
// Low values are quick/linear, higher values compress logarithmically so the
// max standing is a long goal and no recipe unlocks above 40.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { getReputation, addReputation, setReputation } from '../server/db/faction-repo';
import {
  displayStandingFromProgress,
  progressFromDisplayStanding,
  STANDING_MAX,
  STANDING_SOFT_CAP,
} from '../server/game/entities/standing';
import { claimQuest, startQuest } from '../server/game/entities/quest';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { loadGameData } from '../server/schemas/loader';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Стендинг',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});
afterEach(() => db.close());

describe('v1.02 X4-style standing curve', () => {
  it('keeps early standing linear and makes the upper band logarithmic', () => {
    expect(STANDING_MAX).toBe(40);
    expect(STANDING_SOFT_CAP).toBe(10);
    expect(displayStandingFromProgress(10, 'europe')).toBe(10);
    expect(progressFromDisplayStanding(20, 'europe')).toBeGreaterThan(40);
    expect(
      displayStandingFromProgress(progressFromDisplayStanding(20, 'europe'), 'europe'),
    ).toBe(20);
    expect(progressFromDisplayStanding(30, 'europe')).toBeGreaterThan(120);
    expect(progressFromDisplayStanding(40, 'europe')).toBeGreaterThan(1400);
    expect(displayStandingFromProgress(100000, 'europe')).toBe(40);
  });

  it('adds raw points to progress and compresses positive gains', () => {
    expect(addReputation(db, 'europe', 10)).toBe(10);
    const after20 = addReputation(db, 'europe', 20);
    expect(after20).toBeGreaterThan(10);
    expect(after20).toBeLessThan(20);
    const after100 = addReputation(db, 'europe', 100);
    expect(after100).toBeGreaterThan(after20);
    expect(after100).toBeLessThan(40);
    expect(addReputation(db, 'europe', 100000)).toBe(40);
  });

  it('does not let a level-6 faction quest chain reach the cap', () => {
    const raw = gameData.quests.quests
      .filter(
        (quest) =>
          quest.factionId === 'europe' ||
          quest.reputationFactionId === 'europe',
      )
      .reduce((sum, quest) => sum + (quest.rewards.reputation ?? 0), 0);
    expect(raw).toBeGreaterThanOrEqual(80);
    expect(raw).toBeLessThan(200);
    const standing = addReputation(db, 'europe', raw);
    expect(standing).toBeGreaterThan(10);
    expect(standing).toBeLessThan(25);
    expect(standing).toBeLessThan(40);
  });

  it('compresses inflated old saves into the new progress curve on migration', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-standing-'));
    const file = path.join(dir, 'old.db');
    try {
      const old = new Database(file);
      old.exec(`CREATE TABLE character_reputation (
        character_id INTEGER NOT NULL,
        faction_id TEXT NOT NULL,
        value INTEGER NOT NULL DEFAULT 0 CHECK (value >= -100),
        PRIMARY KEY (character_id, faction_id)
      )`);
      old.prepare('INSERT INTO character_reputation (character_id, faction_id, value) VALUES (1, ?, ?)')
        .run('europe', 100);
      old.close();

      const migrated = openDb(file);
      const row = migrated
        .prepare('SELECT value, progress FROM character_reputation WHERE character_id = 1 AND faction_id = ?')
        .get('europe') as { value: number; progress: number };
      expect(row.progress).toBe(100);
      expect(row.value).toBe(displayStandingFromProgress(100, 'europe'));
      expect(row.value).toBeLessThan(40);
      migrated.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps losses proportional, standings capped, and same curve for guilds', () => {
    setReputation(db, 'europe', 40);
    expect(getReputation(db, 'europe')).toBe(40);
    expect(addReputation(db, 'europe', -15)).toBe(25);
    setReputation(db, 'europe', -500);
    expect(getReputation(db, 'europe')).toBe(-100);
    setReputation(db, 'europe', 500);
    expect(getReputation(db, 'europe')).toBe(40);

    const guildRaw = addReputation(db, 'traders_guild', 30);
    expect(guildRaw).toBeGreaterThan(10);
    expect(guildRaw).toBeLessThan(30);
    expect(addReputation(db, 'free_stalkers', 60)).toBeLessThan(40);
    expect(addReputation(db, 'free_stalkers', 100000)).toBe(40);
  });

  it('still turns in quests at the standing cap', () => {
    setReputation(db, 'europe', 40);
    const character = updateCharacter(db, { id: 1, faction_id: 'europe' })!;
    expect(startQuest(db, character, 'europe_medicine', gameData.quests.quests).ok).toBe(true);
    addItem(db, 'medkit', 3);
    db.prepare(
      "UPDATE character_quests SET status = 'completed', progress_json = '{\"0\":3}' WHERE character_id = 1 AND quest_id = 'europe_medicine'",
    ).run();
    const claimed = claimQuest(db, getCharacter(db)!, 'europe_medicine', gameData.quests.quests, {
      levelTable: gameData.levelTable,
      xpConfig: gameData.battleConfig.xp,
      items: gameData.items.items,
      world: gameData.world,
      npcs: gameData.npcs.npcs,
    });
    expect(claimed.ok).toBe(true);
    const row = db
      .prepare("SELECT status FROM character_quests WHERE character_id = 1 AND quest_id = 'europe_medicine'")
      .get() as { status: string };
    expect(row.status).toBe('turned_in');
    expect(getReputation(db, 'europe')).toBe(40);
  });
});
