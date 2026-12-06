// v0.10: out-of-battle online regeneration.
//
// The original TimeZero influence heals 2 x level HP per turn/minute. Our port
// is deliberately out-of-battle only and online-only: the client poll drives the
// tick and the server grants at most one tick per 60 seconds.

import { describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import {
  applyOnlineRegen,
  psiRegenPerMinute,
  regenPerMinute,
  REGEN_INTERVAL_MS,
} from '../server/game/entities/regeneration';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getPerkBonuses } from '../server/game/entities/perk';
import { characterRoutes } from '../server/api/character';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const PERKS = gameData.perks.perks;
const ITEMS = gameData.items.items;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: ITEMS,
  });
  return db;
}

function givePerks(db: Database.Database, ids: string[]): void {
  const character = getCharacter(db)!;
  for (const id of ids) {
    db.prepare(
      'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (?, ?)',
    ).run(character.id, id);
  }
}

function setVitals(db: Database.Database, hpCurrent: number, hpMax = 100): void {
  const character = getCharacter(db)!;
  updateCharacter(db, {
    id: character.id,
    level: 10,
    hp_current: hpCurrent,
    hp_max: hpMax,
  });
}

function setRegenClock(db: Database.Database, at: number | null): void {
  const character = getCharacter(db)!;
  updateCharacter(db, {
    id: character.id,
    last_regen_at: at === null ? null : new Date(at).toISOString(),
  });
}

describe('v0.10 online regeneration', () => {
  it('heals 4 x level per minute and floors at 1', () => {
    expect(regenPerMinute(1)).toBe(4);
    expect(regenPerMinute(5)).toBe(20);
    expect(regenPerMinute(10)).toBe(40);
    expect(regenPerMinute(10, 1.5)).toBe(60);
    expect(regenPerMinute(10, 2)).toBe(80);
    expect(regenPerMinute(1, 0.1)).toBe(1);
  });

  it('restores psi out of battle at 5% of the pool per minute', () => {
    expect(psiRegenPerMinute(210)).toBe(10);
    expect(psiRegenPerMinute(20)).toBe(1);
    const db = makeDb();
    const character = getCharacter(db)!;
    updateCharacter(db, {
      id: character.id,
      level: 10,
      profession: 'psionik',
      psi_current: 10,
    });
    const t0 = Date.parse('2026-12-05T10:00:00.000Z');
    setRegenClock(db, t0);
    const tick = applyOnlineRegen(db, getCharacter(db)!, PERKS, t0 + REGEN_INTERVAL_MS + 1);
    expect(tick.psiRestored).toBe(10);
    expect(tick.character.psi_current).toBe(20);
  });

  it('starts the online clock without healing an old save', () => {
    const db = makeDb();
    setVitals(db, 40);
    setRegenClock(db, null);
    const character = getCharacter(db)!;
    const now = Date.parse('2026-12-05T10:00:00.000Z');

    const first = applyOnlineRegen(db, character, PERKS, now);
    expect(first.healed).toBe(0);
    expect(first.character.hp_current).toBe(40);
    expect(first.character.last_regen_at).toBe('2026-12-05T10:00:00.000Z');
  });

  it('grants exactly one tick after a full minute and no catch-up', () => {
    const db = makeDb();
    setVitals(db, 40);
    const t0 = Date.parse('2026-12-05T10:00:00.000Z');
    setRegenClock(db, t0);

    let result = applyOnlineRegen(
      db,
      getCharacter(db)!,
      PERKS,
      t0 + REGEN_INTERVAL_MS - 1000,
    );
    expect(result.healed).toBe(0);
    expect(result.character.hp_current).toBe(40);

    result = applyOnlineRegen(db, getCharacter(db)!, PERKS, t0 + REGEN_INTERVAL_MS + 1);
    expect(result.healed).toBe(40);
    expect(result.character.hp_current).toBe(80);

    // A gap longer than two intervals is offline: no banked ticks at all.
    result = applyOnlineRegen(
      db,
      getCharacter(db)!,
      PERKS,
      t0 + REGEN_INTERVAL_MS + 24 * 60 * 60 * 1000,
    );
    expect(result.healed).toBe(0);
    expect(result.character.hp_current).toBe(80);
  });

  it('applies the Restoration chain as a replacement multiplier', () => {
    const db = makeDb();
    givePerks(db, ['restoration']);
    expect(getPerkBonuses(['restoration'], PERKS).regenMult).toBe(1.25);
    expect(getPerkBonuses(['restoration', 'restoration_2'], PERKS).regenMult).toBe(1.5);
    expect(
      getPerkBonuses(['restoration', 'restoration_2', 'restoration_3'], PERKS).regenMult,
    ).toBe(2);

    setVitals(db, 40);
    const t0 = Date.parse('2026-12-05T10:00:00.000Z');
    setRegenClock(db, t0);
    const result = applyOnlineRegen(
      db,
      getCharacter(db)!,
      PERKS,
      t0 + REGEN_INTERVAL_MS + 1,
    );
    expect(result.multiplier).toBe(1.25);
    expect(result.healed).toBe(50);
    expect(result.character.hp_current).toBe(90);
  });

  it('does not overheal and still advances the clock at full HP', () => {
    const db = makeDb();
    setVitals(db, 100);
    const t0 = Date.parse('2026-12-05T10:00:00.000Z');
    setRegenClock(db, t0);
    const result = applyOnlineRegen(
      db,
      getCharacter(db)!,
      PERKS,
      t0 + REGEN_INTERVAL_MS + 1,
    );
    expect(result.healed).toBe(0);
    expect(result.character.hp_current).toBe(100);
    expect(result.character.last_regen_at).not.toBe('2026-12-05T10:00:00.000Z');
  });

  it('does not revive a character at 0 HP', () => {
    const db = makeDb();
    setVitals(db, 0);
    const t0 = Date.parse('2026-12-05T10:00:00.000Z');
    setRegenClock(db, t0);
    const result = applyOnlineRegen(
      db,
      getCharacter(db)!,
      PERKS,
      t0 + REGEN_INTERVAL_MS + 1,
    );
    expect(result.healed).toBe(0);
    expect(result.character.hp_current).toBe(0);
  });

  it('exposes regen in GET /api/character', async () => {
    const db = makeDb();
    setVitals(db, 40);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(characterRoutes);

    const response = await app.inject({ method: 'GET', url: '/api/character' });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      character: {
        hp_current: number;
        regen: { perMinute: number; multiplier: number; lastAt: string | null };
      };
    };
    expect(body.character.regen.perMinute).toBe(40);
    expect(body.character.regen.multiplier).toBe(1);
    expect(body.character.regen.lastAt).toBeTruthy();
    expect(body.character.hp_current).toBe(40);
    await app.close();
  });
});
