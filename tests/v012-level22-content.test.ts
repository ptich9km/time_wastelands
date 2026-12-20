// v0.12: level cap 22, table-driven XP, stat cap and high-level content.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter, STAT_MAX } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { applyLevelUp, xpToNextLevel } from '../server/game/battle/formulas';
import { characterRoutes } from '../server/api/character';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let app: FastifyInstance | null = null;
let db: Database.Database | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
  db?.close();
  db = null;
});

async function makeApp() {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Level Tester',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(characterRoutes);
  return app;
}

describe('v0.12 level 22', () => {
  it('extends the level table to 22 and keeps formulas valid', () => {
    expect(gameData.levelTable.levels).toHaveLength(22);
    expect(gameData.levelTable.levels.map((row) => row.level))
      .toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    for (const row of gameData.levelTable.levels) {
      expect(row.hpMax).toBe(50 + 5 * row.end);
      expect(row.apMax).toBe(15 + 2 * row.end);
    }
  });

  it('uses table XP from level 11 and keeps the legacy curve before it', () => {
    expect(xpToNextLevel({ level: 10, config: gameData.battleConfig.xp })).toBe(6000);
    expect(
      xpToNextLevel({
        level: 11,
        config: gameData.battleConfig.xp,
        levelTable: gameData.levelTable,
      }),
    ).toBe(5000);
    expect(
      xpToNextLevel({
        level: 21,
        config: gameData.battleConfig.xp,
        levelTable: gameData.levelTable,
      }),
    ).toBe(60000);
  });

  it('levels 21 to 22 and grants one perk point plus twelve free stat points', () => {
    const base = {
      str: 63, agi: 23, int: 40, end: 75, per: 23, intel: 17,
      hp: 425, hpMax: 425, apMax: 165, level: 21, perkPoints: 20, statPoints: 0,
    };
    const result = applyLevelUp({ character: base, newLevel: 22, levelTable: gameData.levelTable });
    expect(result.leveled).toBe(true);
    expect(result.character.level).toBe(22);
    expect(result.character.perkPoints).toBe(21);
    expect(result.character.statPoints).toBe(12);
    expect(result.character.hpMax).toBe(425); // END stays player-controlled; the 5 points are unspent
  });

  it('rejects spending past the allocated stat cap', async () => {
    const server = await makeApp();
    updateCharacter(server.db, { id: 1, str: 50, stat_points: 12 });
    const res = await server.inject({
      method: 'POST',
      url: '/api/character/stats',
      payload: { stat: 'str', amount: 1 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'stat_cap' });
    expect(STAT_MAX).toBe(50);
  });
});

describe('v0.12 high-level content', () => {
  it('adds mobs up to level 25 and high-level zones', () => {
    const levels = gameData.mobs.mobs.map((mob) => mob.level);
    expect(Math.max(...levels)).toBe(25);
    expect(gameData.mobs.mobs.some((mob) => mob.level >= 20)).toBe(true);
    const high = gameData.world.locations.filter(
      (loc) => loc.levelRange[1] > 10,
    );
    expect(high.length).toBeGreaterThanOrEqual(4);
    expect(high.some((loc) => loc.levelRange[1] >= 25)).toBe(true);
  });

  it('keeps the core armor sets on 8 tiers stretched over 22 levels', () => {
    const sets = gameData.armorSets?.sets ?? [];
    expect(sets.every((set) => set.items.length === 5)).toBe(true);
    const tiers = [...new Set(sets.map((set) => set.level))].sort((a, b) => a - b);
    expect(tiers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // v0.43: the generated tz_* alternatives were removed; every tier still
    // has its one core heavy set.
    for (const tier of [6, 7, 8]) {
      const heavy = sets.filter(
        (set) => set.level === tier && set.weightClass === 'heavy' && !set.profession,
      );
      expect(heavy.length, `tier ${tier}`).toBe(1);
    }
    const weapons = gameData.items.items.filter((item) => item.type === 'weapon');
    expect(
      weapons.filter((item) => ((item as { level?: number }).level ?? 0) >= 6).length,
    ).toBeGreaterThanOrEqual(30);
    expect(Math.max(...weapons.map((item) => (item as { level?: number }).level ?? 0))).toBe(8);
    expect(
      Math.max(
        ...weapons.map(
          (item) => (item as { requirements?: { level?: number } }).requirements?.level ?? 0,
        ),
      ),
    ).toBe(22);
  });

  it('exposes the next XP requirement on the character payload', async () => {
    const server = await makeApp();
    updateCharacter(server.db, { id: 1, level: 11 });
    const res = await server.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(200);
    expect(res.json().character.xpNext).toBe(5000);
    expect(res.json().character.maxLevel).toBe(22);
  });
});
