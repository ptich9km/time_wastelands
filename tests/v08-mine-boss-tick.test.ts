// v0.8: solo play must see mine bosses without a co-op lobby session.

import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { clearMineBoss, listMineBosses } from '../server/db/mine-boss-repo';
import {
  MINE_BOSS_SPAWN_INTERVAL_MS,
  ensureMineBossTick,
} from '../server/game/world/mine-boss-tick';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
const dungeons = gameData.dungeons.dungeons;
let db: Database.Database | null = null;

afterEach(() => {
  db?.close();
  db = null;
});

describe('v0.8 mine boss tick', () => {
  it('spawns one boss, respects the interval and does not stack bosses', () => {
    db = openDb(':memory:');
    const start = MINE_BOSS_SPAWN_INTERVAL_MS + 1;
    const first = ensureMineBossTick(db, dungeons, start, () => 0);
    expect(first).not.toBeNull();
    expect(listMineBosses(db)).toHaveLength(1);

    expect(ensureMineBossTick(db, dungeons, start + 1, () => 0)).toBeNull();
    expect(listMineBosses(db)).toHaveLength(1);

    clearMineBoss(db, first!.dungeonId);
    expect(ensureMineBossTick(db, dungeons, start + 2, () => 0)).toBeNull();

    const next = ensureMineBossTick(
      db,
      dungeons,
      start + MINE_BOSS_SPAWN_INTERVAL_MS,
      () => 0,
    );
    expect(next).not.toBeNull();
    expect(listMineBosses(db)).toHaveLength(1);
  });
});
