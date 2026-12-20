// Stage 9: progression — new level table, perk points, weapon skills.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { characterRoutes } from '../server/api/character';
import { battleRoutes } from '../server/api/battle';
import { createCharacter } from '../server/game/entities/character';
import {
  getSkill,
  getAllSkills,
  incrementSkill,
  skillBonus,
  skillCap,
  skillUsesForNext,
} from '../server/game/entities/skills';
import { applyLevelUp, hitChance } from '../server/game/battle/formulas';
import { getBattle, updateBattleState } from '../server/db/battle-repo';
import { addItem } from '../server/db/inventory-repo';
import type { BattleState } from '../server/game/battle/state';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { LevelTableSchema } from '../server/schemas/level_table';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const levelTable = gameData.levelTable;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

const BASE_CHAR = {
  str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0,
  hp: 65, hpMax: 65, apMax: 21, level: 1, perkPoints: 0, statPoints: 0,
};

describe('level_table (stage 9)', () => {
  it('apMax = 15+2×end и hpMax = 50+5×end для всех уровней', () => {
    for (const row of levelTable.levels) {
      expect(row.apMax, `level ${row.level} apMax`).toBe(15 + 2 * row.end);
      expect(row.hpMax, `level ${row.level} hpMax`).toBe(50 + 5 * row.end);
    }
  });

  it('perkPoints накопительные: 0..9 для уровней 1..10', () => {
    expect(levelTable.levels.map((l) => l.perkPoints)).toEqual(Array.from({ length: 22 }, (_, i) => i));
  });

  it('таблица покрывает уровни 1..10 без дырок', () => {
    expect(levelTable.levels.map((l) => l.level).sort((a, b) => a - b))
      .toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
  });

  it('superRefine отклоняет строку с неверным hpMax', () => {
    const bad = {
      version: '2.0',
      levels: [{ level: 1, str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0, perkPoints: 0, statPoints: 0, apMax: 21, hpMax: 99 }],
    };
    expect(() => LevelTableSchema.parse(bad)).toThrow();
  });
});

describe('applyLevelUp (stage 9)', () => {
  it('level 1 → 2: stats stay, 12 free stat points, perkPoints = 1', () => {
    const r = applyLevelUp({ character: BASE_CHAR, newLevel: 2, levelTable });
    expect(r.leveled).toBe(true);
    const c = r.character;
    expect([c.str, c.agi, c.int, c.end, c.per, c.intel]).toEqual([3, 3, 3, 3, 0, 0]);
    expect(c.hpMax).toBe(65);
    expect(c.apMax).toBe(21);
    expect(c.hp).toBe(65);
    expect(c.perkPoints).toBe(1);
    expect(c.statPoints).toBe(12);
  });

  it('level 2 → 3: stats stay, perkPoints delta is added', () => {
    // v0.4: levelling adds the table's growth to the current stats, so the
    // input must be a consistent level-2 character (the level-2 table row).
    const char = {
      str: 4, agi: 4, int: 4, end: 4, per: 0, intel: 0,
      hp: 70, hpMax: 70, apMax: 23, level: 2, perkPoints: 1, statPoints: 0,
    };
    const r = applyLevelUp({ character: char, newLevel: 3, levelTable });
    const c = r.character;
    expect([c.str, c.agi, c.int, c.end, c.per, c.intel]).toEqual([4, 4, 4, 4, 0, 0]);
    expect(c.hpMax).toBe(70);
    expect(c.apMax).toBe(23);
    expect(c.perkPoints).toBe(2);
    expect(c.statPoints).toBe(12);
  });

  it('preserves spent points and mission-granted bonus points', () => {
    // The level-2 point was already spent: only the level-3 increment remains.
    const spent = {
      str: 4, agi: 4, int: 4, end: 4, per: 0, intel: 0,
      hp: 70, hpMax: 70, apMax: 23, level: 2, perkPoints: 0, statPoints: 0,
    };
    expect(
      applyLevelUp({ character: spent, newLevel: 3, levelTable }).character.perkPoints,
    ).toBe(1);
    // One unspent level point plus one enlistment-office bonus point.
    const withMission = { ...spent, perkPoints: 2 };
    expect(
      applyLevelUp({ character: withMission, newLevel: 3, levelTable }).character
        .perkPoints,
    ).toBe(3);
  });

  it('level 1 → 5 (прыжок): 48 free stat points, perkPoints = 4', () => {
    const r = applyLevelUp({ character: BASE_CHAR, newLevel: 5, levelTable });
    expect(r.character.str).toBe(3);
    expect(r.character.hpMax).toBe(65);
    expect(r.character.perkPoints).toBe(4);
    expect(r.character.statPoints).toBe(48);
  });

  it('level 5 → 5: leveled false, статы не меняются', () => {
    const char = { ...BASE_CHAR, level: 5, perkPoints: 4 };
    const r = applyLevelUp({ character: char, newLevel: 5, levelTable });
    expect(r.leveled).toBe(false);
    expect(r.character).toBe(char);
  });
});

describe('weapon skills', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('createCharacter инициализирует 8 строк (value 0, uses 0)', () => {
    const rows = getAllSkills(db);
    expect(rows).toHaveLength(8);
    expect(rows.map((r) => r.skillType).sort())
      .toEqual(['armor', 'cooking', 'medicine', 'weapon_heavy', 'weapon_light', 'weapon_medium', 'weapon_melee', 'weapon_sniper']);
    for (const row of rows) {
      expect(row.value).toBe(0);
      expect(row.uses).toBe(0);
    }
  });

  it('getSkill без строки → 0 (ленивая инициализация)', () => {
    const empty = openDb(':memory:');
    createCharacter(empty, {
      name: 'Странник',
      startLocationId: gameData.world.startLocationId,
    });
    empty.prepare('DELETE FROM skills').run();
    expect(getSkill(empty, 'weapon_light')).toBe(0);
    empty.close();
  });

  it('1 успешная атака → первое очко сразу (value 1, uses 0)', () => {
    // v0.5-fix: the first point costs one use, like early WoW weapon skill.
    expect(incrementSkill(db, 'weapon_light', gameData.battleConfig.skills.weapon))
      .toMatchObject({ value: 1, uses: 0 });
    const row = getAllSkills(db).find((r) => r.skillType === 'weapon_light')!;
    expect(row.value).toBe(1);
    expect(row.uses).toBe(0);
  });

  it('10 успешных атак → value 10: кривая дорожает по ходу', () => {
    for (let i = 0; i < 10; i++) {
      incrementSkill(db, 'weapon_light', gameData.battleConfig.skills.weapon);
    }
    const row = getAllSkills(db).find((r) => r.skillType === 'weapon_light')!;
    // With curveDivisor 20 the first ten points cost one use each.
    expect(row.value).toBe(10);
    expect(row.uses).toBe(0);
  });

  it('на капе уровня навык не растёт (value 10, maxed)', () => {
    db.prepare("UPDATE skills SET value = 10 WHERE skill_type = 'weapon_light'").run();
    expect(incrementSkill(db, 'weapon_light', gameData.battleConfig.skills.weapon))
      .toEqual({ value: 10, uses: 0, need: 0, maxed: true });
  });

  it('Swift Learner: множитель роста сокращает цену очка', () => {
    const cfg = gameData.battleConfig.skills.weapon;
    // Raise level so the cap is above the probe value, then set value 60:
    // base cost 1+floor(60/20)=4 uses; Swift Learner I+II (×1.56) rounds to 3.
    db.prepare("UPDATE characters SET level = 10 WHERE id = 1").run();
    db.prepare("UPDATE skills SET value = 60 WHERE skill_type = 'weapon_light'").run();
    expect(skillUsesForNext(60, cfg)).toBe(4);
    for (let i = 0; i < 3; i++) {
      incrementSkill(db, 'weapon_light', cfg, 1.56);
    }
    expect(getSkill(db, 'weapon_light')).toBe(61);
  });

  it('skillBonus: доля капа, а не абсолютное значение', () => {
    const cfg = gameData.battleConfig.skills.weapon;
    expect(skillCap(1, cfg)).toBe(10);
    expect(skillCap(10, cfg)).toBe(100);
    expect(skillBonus(0, 1, cfg)).toBe(0);
    expect(skillBonus(5, 1, cfg)).toBe(5); // 50% of a level-1 cap → +5 accuracy
    expect(skillBonus(10, 1, cfg)).toBe(10); // full cap → +10
    expect(skillBonus(10, 10, cfg)).toBe(1); // same 10 points at level 10 → 10%
    expect(skillBonus(100, 10, cfg)).toBe(10);
    expect(skillUsesForNext(0, cfg)).toBe(1);
    expect(skillUsesForNext(100, cfg)).toBe(6);
  });
});

describe('hitChance с бонусом навыка', () => {
  const cfg = gameData.battleConfig;
  const params = {
    perAttacker: 5,
    agiTarget: 5,
    zone: 'torso' as const,
    distanceHexes: 2,
    weapon: { range: 5, spread: 50, sniper: false },
    positionAttacker: 'stand' as const,
    positionTarget: 'stand' as const,
    coverTarget: false,
    config: cfg.hit,
    perConfig: cfg.per,
    sniperConfig: cfg.distance.sniper,
  };

  it('weaponSkillBonus прибавляется к шансу', () => {
    const base = hitChance(params).chance;
    const boosted = hitChance({ ...params, weaponSkillBonus: 7 }).chance;
    expect(boosted).toBeCloseTo(base + 7, 5);
  });

  it('без бонуса результат прежний (0 по умолчанию)', () => {
    expect(hitChance(params).chance).toBe(hitChance({ ...params, weaponSkillBonus: 0 }).chance);
  });
});

describe('stage 9 API', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.db = openDb(':memory:');
    app.gameData = gameData;
    await app.register(characterRoutes);
    await app.register(battleRoutes);
    await app.listen({ port: 0, host: '127.0.0.1' });
    baseUrl = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    await fetch(`${baseUrl}/api/character`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Странник' }),
    });
  });

  afterEach(async () => {
    await app.close();
    app.db.close();
    vi.restoreAllMocks();
  });

  const post = (url: string, payload?: unknown) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      ...(payload === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
    });

  async function startBattle(): Promise<string> {
    const res = await post('/api/battle/start', { mobIds: ['pipe_rat'] });
    expect(res.status).toBe(201);
    return ((await res.json()) as { battleId: string }).battleId;
  }

  // Places the mob at a given distance with a clean map and full player AP.
  function setupShot(battleId: string, distance: number): BattleState {
    const state = getBattle(app.db, battleId)!;
    state.map.obstacles = [];
    const player = state.participants.find((p) => p.kind === 'player')!;
    player.ap = player.apMax;
    const mob = state.participants.find((p) => p.kind === 'mob')!;
    mob.hex = { q: player.hex.q + distance, r: player.hex.r };
    mob.hp = 100;
    mob.hpMax = 100;
    updateBattleState(app.db, state);
    return state;
  }

  it('GET /api/character → perk_points и skills (7 навыков)', async () => {
    const res = await fetch(`${baseUrl}/api/character`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      character: { perk_points: number; skills: Array<{ skillType: string; value: number; uses: number }> };
    };
    expect(data.character.perk_points).toBe(1); // v0.8 creation grant
    expect(data.character.skills).toHaveLength(8);
    for (const s of data.character.skills) {
      expect(s.value).toBe(0);
      expect(s.uses).toBe(0);
    }
  });

  it('успешный выстрел (труба, вплотную) → первое очко навыка', async () => {
    const battleId = await startBattle();
    setupShot(battleId, 1);
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // point-blank torso: 95%, deterministic hit
    const res = await post(`/api/battle/${battleId}/action`, {
      action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    });
    expect(res.status).toBe(200);
    // v0.5-fix: the first point costs one use, so a single hit already levels it.
    const row = getAllSkills(app.db).find((r) => r.skillType === 'weapon_melee')!;
    expect(row.value).toBe(1);
    expect(row.uses).toBe(0);
  });

  it('промах (пистолет на дистанции, RNG 0.999) → uses не меняется', async () => {
    // Equip the pistol before the battle starts.
    app.db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    app.db
      .prepare("INSERT INTO inventory (character_id, item_id, qty, equipped_slot) VALUES (1, 'army_pistol', 1, 'weapon')")
      .run();
    addItem(app.db, 'ammo_light', 2);
    const battleId = await startBattle();
    setupShot(battleId, 3); // pistol range 3, chance < 100
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const res = await post(`/api/battle/${battleId}/action`, {
      action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
    });
    expect(res.status).toBe(200);
    const skills = getAllSkills(app.db);
    expect(skills.find((r) => r.skillType === 'weapon_light')!.uses).toBe(0);
    expect(skills.every((r) => r.uses === 0)).toBe(true);
  });

  it('10 попаданий подряд → value 10', async () => {
    for (let i = 0; i < 10; i++) {
      const battleId = await startBattle();
      setupShot(battleId, 1);
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const res = await post(`/api/battle/${battleId}/action`, {
        action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      });
      expect(res.status).toBe(200);
      // Finish the battle so the next start is allowed.
      await post(`/api/battle/${battleId}/abandon`);
      vi.restoreAllMocks();
    }
    const row = getAllSkills(app.db).find((r) => r.skillType === 'weapon_melee')!;
    expect(row.value).toBe(10);
    expect(row.uses).toBe(0);
  });
});
