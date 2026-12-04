// v0.6: military rank ladder and psi awakening. Ranks grant their perks
// automatically from mission completions; the psi tab is gated by a level-6
// quest and its perks trade firearm damage for psi power and AP.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import {
  getAvailablePerks,
  getCharacterPerks,
  getPerkBonuses,
  takePerk,
} from '../server/game/entities/perk';
import { getMilitaryState, syncMilitaryRanks } from '../server/game/entities/military';
import { claimQuest } from '../server/game/entities/quest';
import { perkRoutes } from '../server/api/perks';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const RANKS = gameData.militaryRanks!.ranks;
const PERKS = gameData.perks.perks;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Рядовой',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  return db;
}

function addMissions(db: Database.Database, count: number): void {
  db.prepare(
    `INSERT INTO character_missions
       (character_id, mission_id, completions, first_completed_at, last_completed_at)
     VALUES (1, 'clear_warehouse', ?, ?, ?)
     ON CONFLICT(character_id, mission_id) DO UPDATE SET completions = excluded.completions`,
  ).run(count, new Date().toISOString(), new Date().toISOString());
}

describe('military rank ladder', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('derives the rank from mission completions and grants its perk', () => {
    expect(getMilitaryState(db, RANKS).rank).toBeNull();
    expect(syncMilitaryRanks(db, RANKS).rank?.rank).toBeUndefined();

    addMissions(db, 1);
    const first = syncMilitaryRanks(db, RANKS);
    expect(first.rank?.id).toBe('private');
    expect(getCharacterPerks(db)).toContain('rank_private');
    expect(getCharacter(db)!.perk_points).toBe(1); // creation grant

    addMissions(db, 3);
    const second = syncMilitaryRanks(db, RANKS);
    expect(second.rank?.id).toBe('corporal');
    expect(second.next?.id).toBe('sergeant');
    expect(getCharacterPerks(db)).toEqual(
      expect.arrayContaining(['rank_private', 'rank_corporal']),
    );
  });

  it('includes earned rank perks in the combat bonuses', () => {
    addMissions(db, 3);
    syncMilitaryRanks(db, RANKS);
    const bonuses = getPerkBonuses(getCharacterPerks(db), PERKS);
    expect(bonuses.hitBonusFlat).toBe(2);
    expect(bonuses.armorBonusFlat).toBe(3);
  });

  it('exposes the rank state and auto-taken perks through GET /api/perks', async () => {
    addMissions(db, 6);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(perkRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/perks' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.military.rank.id).toBe('sergeant');
    expect(body.military.totalMissions).toBe(6);
    const privatePerk = body.available.find(
      (entry: { perkId: string }) => entry.perkId === 'rank_private',
    );
    expect(privatePerk.isTaken).toBe(true);
    expect(privatePerk.canTake).toBe(false);
    await app.close();
  });
});

describe('psi awakening', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  function finishPsiQuest(): void {
    updateCharacter(db, { id: 1, level: 6, perk_points: 5 });
    db.prepare(
      `INSERT INTO character_quests (character_id, quest_id, status, progress_json, completed_at)
       VALUES (1, 'psi_awakening', 'completed', '{"0":1}', ?)`,
    ).run(new Date().toISOString());
    const result = claimQuest(db, getCharacter(db)!, 'psi_awakening', gameData.quests.quests, {
      levelTable: gameData.levelTable,
      xpConfig: gameData.battleConfig.xp,
      items: gameData.items.items,
    });
    expect(result.ok).toBe(true);
  }

  it('is closed before the quest and open after the level-6 quest', () => {
    const before = getCharacter(db)!;
    const locked = getAvailablePerks(
      db,
      { ...before, psiUnlocked: false },
      PERKS,
    ).find((entry) => entry.perk.id === 'psi_attunement')!;
    expect(locked.reason).toBe('psi');

    finishPsiQuest();
    const awakened = getCharacter(db)!;
    expect(awakened.psi_awakened).toBe(1);
    expect(awakened.psi_current).toBe(awakened.level * 15);
    const open = getAvailablePerks(
      db,
      { ...awakened, psiUnlocked: true },
      PERKS,
    ).find((entry) => entry.perk.id === 'psi_attunement')!;
    expect(open.canTake).toBe(true);
  });

  it('reduces actual AP when a psi perk with an AP penalty is taken', () => {
    finishPsiQuest();
    const before = getCharacter(db)!;
    const character = { ...before, psiUnlocked: true };
    expect(takePerk(db, character, 'psi_attunement', PERKS).ok).toBe(true);
    expect(
      takePerk(
        db,
        { ...getCharacter(db)!, psiUnlocked: true },
        'psi_focus',
        PERKS,
      ).ok,
    ).toBe(true);
    expect(getCharacter(db)!.ap_max).toBe(before.ap_max - 1);
  });

  it('applies firearm and AP trade-offs to psi perks', () => {
    finishPsiQuest();
    const bonuses = getPerkBonuses(
      ['psi_attunement', 'psi_focus', 'psi_overload'],
      PERKS,
    );
    expect(bonuses.psiDamageMult).toBeCloseTo(1.2, 10);
    expect(bonuses.firearmDamageMult).toBeCloseTo(0.95 * 0.9 * 0.75, 10);
    expect(bonuses.apFlat).toBe(-3);
  });

  it('unlocks active abilities after awakening', async () => {
    finishPsiQuest();
    updateCharacter(db, { id: 1, psi_current: 90 });
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    const { abilityRoutes } = await import('../server/api/abilities');
    await app.register(abilityRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/abilities' });
    expect(res.statusCode).toBe(200);
    expect(res.json().available).toBe(true);
    expect(res.json().psychic ?? res.json().abilities.length).toBeTruthy();
    await app.close();
  });
});
