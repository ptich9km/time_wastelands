// v0.2-B1a-fix: effective hp_max/ap_max are persisted on the character row,
// so the UI, the REST API and buildBattleState all read the same numbers.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, recalcDerivedStats } from '../server/game/entities/character';
import { updateCharacter, getCharacter } from '../server/db/character-repo';
import { takePerk } from '../server/game/entities/perk';
import { applyLevelUp } from '../server/game/battle/formulas';
import { buildBattleState } from '../server/game/battle/start';
import { characterRoutes } from '../server/api/character';
import { perkRoutes } from '../server/api/perks';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const PERKS = gameData.perks.perks;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

// Level 2 with canonical derived stats for end = 4 (hp 70, ap 23) and one
// perk point. This mirrors a real level-up, which persists those values.
function levelTwo(db: Database.Database) {
  const current = getCharacter(db)!;
  const base = recalcDerivedStats(
    { ...current, level: 2, agi: 4, end: 4, intel: 1, perk_points: 1 },
    { maxHpFlat: 0, apFlat: 0 },
  );
  return updateCharacter(db, {
    id: 1,
    level: 2,
    agi: 4,
    end: 4,
    intel: 1,
    perk_points: 1,
    hp_max: base.hp_max,
    ap_max: base.ap_max,
    hp_current: base.hp_current,
  });
}

describe('recalcDerivedStats', () => {
  it('считает hp/ap от end, прибавляет перки и режет hp_current', () => {
    const result = recalcDerivedStats(
      { end: 4, hp_current: 999, hp_max: 65, ap_max: 21 },
      { maxHpFlat: 10, apFlat: 3 },
    );
    expect(result.hp_max).toBe(50 + 5 * 4 + 10);
    expect(result.ap_max).toBe(15 + 2 * 4 + 3);
    expect(result.hp_current).toBe(result.hp_max);
  });
});

describe('takePerk persists derived stats', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('tough_skin: characters.hp_max += 10', () => {
    const character = levelTwo(db);
    expect(character.hp_max).toBe(70);
    expect(takePerk(db, character, 'tough_skin', PERKS).ok).toBe(true);
    const stored = getCharacter(db)!;
    expect(stored.hp_max).toBe(80);
    expect(stored.hp_max - character.hp_max).toBe(10);
  });

  it('quick_hands: characters.ap_max += 3', () => {
    const character = levelTwo(db);
    expect(character.ap_max).toBe(23);
    expect(takePerk(db, character, 'quick_hands', PERKS).ok).toBe(true);
    expect(getCharacter(db)!.ap_max).toBe(26);
  });
});

describe('applyLevelUp keeps perk bonuses', () => {
  const BASE_CHAR = {
    str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0,
    hp: 65, hpMax: 65, apMax: 21, level: 1, perkPoints: 0, statPoints: 0,
  };

  it('level 1 → 2 без перков: hp_max 65, ap_max 21', () => {
    const result = applyLevelUp({
      character: BASE_CHAR,
      newLevel: 2,
      levelTable: gameData.levelTable,
    });
    expect(result.character.hpMax).toBe(65);
    expect(result.character.apMax).toBe(21);
  });

  it('level 1 → 2 с tough_skin/quick_hands: hp_max 75, ap_max 24', () => {
    const result = applyLevelUp({
      character: BASE_CHAR,
      newLevel: 2,
      levelTable: gameData.levelTable,
      perkBonuses: { maxHpFlat: 10, apFlat: 3 },
    });
    expect(result.character.hpMax).toBe(75);
    expect(result.character.apMax).toBe(24);
    expect(result.character.hp).toBe(75);
  });
});

describe('buildBattleState reads stored effective stats', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('hpMax = characters.hp_max, maxHpFlat не применяется повторно', () => {
    const character = levelTwo(db);
    expect(takePerk(db, character, 'tough_skin', PERKS).ok).toBe(true);
    const stored = getCharacter(db)!;
    expect(stored.hp_max).toBe(80);

    const state = buildBattleState(
      db,
      gameData.world,
      stored,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    expect(player.hpMax).toBe(stored.hp_max);
    expect(player.hpMax).toBe(80);
    expect(player.hpMax).not.toBe(90);
  });
});

describe('GET /api/character shows persisted effective hp_max', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    levelTwo(db);
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(characterRoutes);
    await app.register(perkRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('после takePerk tough_skin API отдаёт hp_max из БД (80)', async () => {
    const take = await app.inject({
      method: 'POST',
      url: '/api/perks/take',
      payload: { perkId: 'tough_skin' },
    });
    expect(take.statusCode).toBe(200);

    const res = await app.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(200);
    expect(res.json().character.hp_max).toBe(80);
  });
});
