// v0.2-B3/B4: unified skills (armor + medicine) and the weapon_skills migration.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { skillRoutes } from '../server/api/skills';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import {
  SKILL_TYPES,
  getAllSkills,
  getSkill,
  skillBonus,
  getSkillFlatBonus,
  getSkillUses,
  getWeaponSkillType,
  incrementSkill,
  skillUsesForNext,
} from '../server/game/entities/skills';
import { armorAbsorb } from '../server/game/battle/formulas';
import { buildBattleState } from '../server/game/battle/start';
import { runEnemyTurn } from '../server/game/battle/engine';
import { syncAfterBattle } from '../server/game/battle/sync';
import type { BattleState } from '../server/game/battle/state';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const config = gameData.battleConfig;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function setSkill(db: Database.Database, skillType: string, value: number, uses = 0): void {
  db.prepare('UPDATE skills SET value = ?, uses = ? WHERE skill_type = ?').run(value, uses, skillType);
}

function makeBattleState(db: Database.Database): BattleState {
  const character = getCharacter(db)!;
  const mob = gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!;
  return buildBattleState(
    db,
    gameData.world,
    character,
    [mob],
    'ru',
    gameData.items.items,
    [],
    config,
  );
}

function cyclingRng(): () => number {
  const seq = [0.2, 0.7, 0.1, 0.9, 0.4, 0.6, 0.3, 0.8];
  let i = 0;
  return () => seq[i++ % seq.length];
}

describe('skills migration (weapon_skills → skills)', () => {
  const files: string[] = [];

  function makeLegacyFile(): string {
    const file = path.join(
      os.tmpdir(),
      `tw-skills-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
    );
    files.push(file);
    const db = openDb(file);
    db.prepare(
      'INSERT INTO characters (id, name, hp_current, hp_max, ap_max, location_id) VALUES (1, ?, 65, 65, 21, ?)',
    ).run('Странник', gameData.world.startLocationId);
    db.exec(`
      CREATE TABLE weapon_skills (
        character_id INTEGER NOT NULL DEFAULT 1 CHECK (character_id = 1),
        weapon_category TEXT NOT NULL CHECK (weapon_category IN ('light','medium','heavy','sniper','melee')),
        skill INTEGER NOT NULL DEFAULT 0 CHECK (skill >= 0 AND skill <= 100),
        hits INTEGER NOT NULL DEFAULT 0 CHECK (hits >= 0),
        PRIMARY KEY (character_id, weapon_category),
        FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
      );
      INSERT INTO weapon_skills (character_id, weapon_category, skill, hits)
        VALUES (1, 'light', 5, 3), (1, 'sniper', 40, 7);
    `);
    db.close();
    return file;
  }

  afterEach(() => {
    for (const file of files.splice(0)) {
      for (const suffix of ['', '-wal', '-shm']) {
        try {
          fs.unlinkSync(file + suffix);
        } catch {
          // already gone
        }
      }
    }
  });

  it('переносит данные в skills и удаляет weapon_skills', () => {
    const file = makeLegacyFile();
    const db = openDb(file);
    expect(getSkill(db, 'weapon_light')).toBe(5);
    expect(getSkillUses(db, 'weapon_light')).toBe(3);
    expect(getSkill(db, 'weapon_sniper')).toBe(40);
    expect(getSkillUses(db, 'weapon_sniper')).toBe(7);
    const legacy = db
      .prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'weapon_skills'")
      .get();
    expect(legacy).toBeUndefined();
    db.close();
  });

  it('перестраивает старую таблицу skills со CHECK (uses <= 9) (v0.5-fix)', () => {
    const file = path.join(
      os.tmpdir(),
      `tw-skills-uses-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
    );
    files.push(file);
    const raw = new Database(file);
    raw.exec(`
      CREATE TABLE skills (
        character_id INTEGER NOT NULL,
        skill_type TEXT NOT NULL CHECK (skill_type IN ('weapon_light','weapon_medium','weapon_heavy','weapon_sniper','weapon_melee','armor','medicine')),
        value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0 AND value <= 100),
        uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0 AND uses <= 9),
        PRIMARY KEY (character_id, skill_type)
      );
      INSERT INTO skills VALUES (1, 'weapon_light', 4, 3), (1, 'armor', 2, 9);
    `);
    raw.close();

    const db = openDb(file);
    db.prepare(
      'INSERT INTO characters (id, name, hp_current, hp_max, ap_max, location_id) VALUES (1, ?, 65, 65, 21, ?)',
    ).run('Странник', gameData.world.startLocationId);
    expect(getSkill(db, 'weapon_light')).toBe(4);
    expect(getSkillUses(db, 'armor')).toBe(9);
    // At value 40 the curve needs 11 uses; the old check rejected anything > 9.
    db.prepare("UPDATE skills SET uses = 11 WHERE skill_type = 'weapon_light'").run();
    expect(getSkillUses(db, 'weapon_light')).toBe(11);
    db.close();
  });

  it('идемпотентна: повторный openDb не ломает и не дублирует данные', () => {
    const file = makeLegacyFile();
    openDb(file).close();
    const db = openDb(file);
    expect(getSkill(db, 'weapon_light')).toBe(5);
    const count = (
      db
        .prepare("SELECT COUNT(*) AS c FROM skills WHERE skill_type = 'weapon_light'")
        .get() as { c: number }
    ).c;
    expect(count).toBe(1);
    db.close();
  });
});

describe('skills entity (v0.2-B3/B4)', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('createCharacter создаёт 7 навыков 0/0', () => {
    expect(getAllSkills(db)).toHaveLength(7);
    for (const row of getAllSkills(db)) {
      expect(row.value).toBe(0);
      expect(row.uses).toBe(0);
    }
    expect(SKILL_TYPES).toHaveLength(7);
  });

  it('incrementSkill: первое очко — сразу, дальше нужен прогресс', () => {
    // v0.5-fix: cost curve starts at 1 use and grows with the value.
    expect(incrementSkill(db, 'armor', config.skills.armor))
      .toMatchObject({ value: 1, uses: 0 });
    expect(getSkill(db, 'armor')).toBe(1);
    // 1..3 still cost one use each, 4 costs two: four more uses reach 4 with 1/2.
    for (let i = 0; i < 4; i++) incrementSkill(db, 'armor', config.skills.armor);
    expect(getSkill(db, 'armor')).toBe(4);
    expect(skillUsesForNext(4, config.skills.armor)).toBe(2);
  });

  it('incrementSkill: на капе уровня рост останавливается', () => {
    setSkill(db, 'medicine', 10, 3); // level 1 cap = 10
    expect(incrementSkill(db, 'medicine', config.skills.medicine))
      .toEqual({ value: 10, uses: 3, need: 0, maxed: true });
    expect(getSkillUses(db, 'medicine')).toBe(3);
  });

  it('skillBonus: 0 → 0, половина капа → 5, кап → 10', () => {
    const cfg = config.skills.weapon;
    expect(skillBonus(0, 1, cfg)).toBe(0);
    expect(skillBonus(5, 1, cfg)).toBe(5);
    expect(skillBonus(10, 1, cfg)).toBe(10);
    // Same 55 points are worth 55% of the level-10 cap → +6 accuracy.
    expect(skillBonus(55, 10, cfg)).toBe(6);
    expect(skillBonus(100, 10, cfg)).toBe(10);
  });

  it('getWeaponSkillType: категории → weapon_*', () => {
    expect(getWeaponSkillType('light')).toBe('weapon_light');
    expect(getWeaponSkillType('melee')).toBe('weapon_melee');
  });

  it('конфиг: уровень ×10 очков, кривая 1 + value/4, оружие +10/+10%', () => {
    expect(config.skills.weapon).toMatchObject({
      pointsPerLevel: 10,
      curveDivisor: 4,
      maxBonus: 10,
      maxDamageBonus: 0.1,
    });
    expect(config.skills.armor.bonusPerPoint).toBe(0.5);
    expect(config.skills.medicine.bonusPerPoint).toBe(0.2);
  });
});

describe('armor skill (v0.2-B3)', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('armorAbsorb: armorSkillBonus 5 добавляет 5 брони', () => {
    const base = armorAbsorb({
      armorValue: 20,
      weaponLevel: 5,
      angle: 'front',
      config: config.armor,
    });
    const boosted = armorAbsorb({
      armorValue: 20,
      weaponLevel: 5,
      angle: 'front',
      config: config.armor,
      armorSkillBonus: 5,
    });
    expect(boosted).toBeGreaterThan(base);
    expect(boosted).toBe(
      armorAbsorb({ armorValue: 25, weaponLevel: 5, angle: 'front', config: config.armor }),
    );
  });

  it('armor skill 10 → +5 брони через getSkillFlatBonus', () => {
    setSkill(db, 'armor', 10);
    expect(getSkillFlatBonus(db, 'armor', config.skills.armor)).toBe(5);
  });

  it('runEnemyTurn: высокий навык брони уменьшает урон мобов', () => {
    setSkill(db, 'armor', 100); // +50 flat armor
    const bonus = getSkillFlatBonus(db, 'armor', config.skills.armor);
    expect(bonus).toBe(50);

    const prepare = (): BattleState => {
      const state = makeBattleState(db);
      state.phase = 'enemy_turn';
      state.currentActorId = 'mob_1';
      state.map.obstacles = [];
      const player = state.participants.find((p) => p.kind === 'player')!;
      const mob = state.participants.find((p) => p.kind === 'mob')!;
      mob.hex = { q: player.hex.q + 1, r: player.hex.r };
      mob.ap = mob.apMax;
      return state;
    };

    const before = prepare();
    const withoutSkill = runEnemyTurn({
      state: structuredClone(before),
      config,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      rng: cyclingRng(),
      lang: 'ru',
      armorSkillBonus: 0,
    });
    const withSkill = runEnemyTurn({
      state: structuredClone(before),
      config,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      rng: cyclingRng(),
      lang: 'ru',
      armorSkillBonus: bonus,
    });

    const startHp = before.participants.find((p) => p.kind === 'player')!.hp;
    const hpWithout = withoutSkill.newState.participants.find((p) => p.kind === 'player')!.hp;
    const hpWith = withSkill.newState.participants.find((p) => p.kind === 'player')!.hp;
    expect(hpWithout).toBeLessThan(startHp); // the mob did hit
    expect(hpWith).toBeGreaterThan(hpWithout);
  });

  it('sync: бой с уроном даёт 1 использование брони (10 боёв → +1)', () => {
    for (let i = 0; i < 10; i++) {
      updateCharacter(db, { id: 1, hp_current: 65 });
      const state = makeBattleState(db);
      const player = state.participants.find((p) => p.kind === 'player')!;
      player.hp = player.hp - 10;
      const fled: BattleState = {
        ...state,
        status: 'fled',
        result: 'fled',
        phase: 'finished',
      };
      syncAfterBattle({
        db,
        state: fled,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
      });
    }
    expect(getSkill(db, 'armor')).toBe(7);
    expect(getSkillUses(db, 'armor')).toBe(0);
  });

  it('sync: без урона навык брони не растёт', () => {
    for (let i = 0; i < 10; i++) {
      const state = makeBattleState(db);
      const fled: BattleState = {
        ...state,
        status: 'fled',
        result: 'fled',
        phase: 'finished',
      };
      syncAfterBattle({
        db,
        state: fled,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
      });
    }
    expect(getSkill(db, 'armor')).toBe(0);
    expect(getSkillUses(db, 'armor')).toBe(0);
  });
});

describe('medicine skill (v0.2-B4)', () => {
  let app: FastifyInstance;
  let baseUrl: string;

  beforeEach(async () => {
    app = Fastify();
    app.db = openDb(':memory:');
    app.gameData = gameData;
    await app.register(characterRoutes);
    await app.register(inventoryRoutes);
    await app.register(skillRoutes);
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

  async function useMedkit(): Promise<{ status: number; data: { healed?: number } }> {
    addItem(app.db, 'medkit', 1);
    const row = getInventory(app.db).find((r) => r.itemId === 'medkit')!;
    const res = await post('/api/inventory/use', { inventoryId: row.id });
    return { status: res.status, data: (await res.json()) as { healed?: number } };
  }

  it('GET /api/skills → 7 навыков', async () => {
    const res = await fetch(`${baseUrl}/api/skills`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { skills: Array<{ skillType: string; value: number; uses: number }> };
    expect(data.skills).toHaveLength(7);
    expect(data.skills.map((s) => s.skillType)).toEqual([...SKILL_TYPES]);
  });

  it('аптечка: medicine 10 → лечение +2 HP', async () => {
    setSkill(app.db, 'medicine', 10);
    updateCharacter(app.db, { id: 1, hp_current: 30 }); // hp_max 65, missing 35
    const { status, data } = await useMedkit();
    expect(status).toBe(200);
    expect(data.healed).toBe(22); // 20 base + 2 medicine
    expect(getCharacter(app.db)!.hp_current).toBe(52);
  });

  it('аптечка без medicine-бонуса лечит базовые 20', async () => {
    updateCharacter(app.db, { id: 1, hp_current: 30 });
    const { status, data } = await useMedkit();
    expect(status).toBe(200);
    expect(data.healed).toBe(20);
  });

  it('аптечка растит medicine: 10 использований → 7 очков (кривая)', async () => {
    for (let i = 0; i < 10; i++) {
      updateCharacter(app.db, { id: 1, hp_current: 1 });
      const { status } = await useMedkit();
      expect(status).toBe(200);
    }
    expect(getSkill(app.db, 'medicine')).toBe(7);
    expect(getSkillUses(app.db, 'medicine')).toBe(0);
  });

  it('полное HP: аптечка не тратится и medicine не растёт', async () => {
    // Character starts at full HP.
    const before = getInventory(app.db).find((r) => r.itemId === 'medkit')?.qty ?? 0;
    const { status } = await useMedkit();
    expect(status).toBe(400);
    expect(getSkill(app.db, 'medicine')).toBe(0);
    expect(getSkillUses(app.db, 'medicine')).toBe(0);
    expect(getInventory(app.db).find((r) => r.itemId === 'medkit')?.qty ?? 0).toBe(before + 1);
  });

  it('госпиталь: medicine не влияет — полное HP, цена max(5, недостача)', async () => {
    setSkill(app.db, 'medicine', 100);
    updateCharacter(app.db, { id: 1, hp_current: 30, money: 100 });
    const res = await post('/api/character/heal');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { cost: number };
    expect(data.cost).toBe(35); // full price: no medicine discount
    expect(getCharacter(app.db)!.hp_current).toBe(65);
    expect(getCharacter(app.db)!.money).toBe(65);
    expect(getSkillUses(app.db, 'medicine')).toBe(0);
  });
});
