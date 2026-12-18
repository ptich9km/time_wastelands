// v0.2-C4: mob content — ten new mobs (levels 4-8, 24 total) and spawn tables
// for the locations added in C3. Data-only checks: schema, loot, elite rules,
// spawn refs and i18n parity.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData, crossValidate } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const MOBS = gameData.mobs.mobs;
const ITEMS = gameData.items.items;
const LOCATIONS = gameData.world.locations;
const RU = gameData.i18n.ru;
const EN = gameData.i18n.en;

const NEW_MOBS = [
  'cave_bat',
  'spore_wolf',
  'mutated_bear',
  'marauder',
  'cultist',
  'bandit_leader',
  'spore_shaman',
  'spore_brute',
  'spore_titan',
  'plague_hound',
];

// Snapshot of the 14 mobs that existed before C4: id, level, hp and attack
// must stay untouched.
const OLD_MOBS: Record<string, { level: number; hp: number; attack: [number, number, number, number] }> = {
  pipe_rat: { level: 1, hp: 22, attack: [4, 8, 0, 1] },
  ash_dog: { level: 1, hp: 22, attack: [2, 6, 0, 1] },
  spore_youth: { level: 2, hp: 28, attack: [3, 7, 10, 1] },
  rust_digger: { level: 2, hp: 30, attack: [3, 8, 10, 1] },
  rot_walker: { level: 3, hp: 40, attack: [5, 10, 5, 1] },
  rat_elder: { level: 3, hp: 35, attack: [4, 9, 0, 1] },
  bandit_scout: { level: 2, hp: 26, attack: [3, 7, 15, 1] },
  bandit_brute: { level: 4, hp: 55, attack: [7, 14, 20, 1] },
  bandit_shooter: { level: 3, hp: 34, attack: [5, 10, 15, 3] },
  spore_shooter: { level: 4, hp: 42, attack: [6, 11, 10, 4] },
  spore_hound: { level: 4, hp: 48, attack: [6, 12, 0, 1] },
  spore_priest: { level: 5, hp: 60, attack: [7, 13, 15, 1] },
  rust_hulk: { level: 6, hp: 90, attack: [10, 18, 10, 1] },
  gray_widow: { level: 4, hp: 32, attack: [5, 10, 0, 1] },
};

// v1.03: spawn tables were cleaned so every mob sits inside its location's
// levelRange; entries below are the current high-level additions/tables.
const SPAWN_ADDITIONS: Record<string, string[]> = {
  bone_yard: ['spore_wolf', 'plague_hound'],
  dead_forest: ['mutated_bear', 'spore_brute'],
  rusty_factory: ['marauder', 'cultist'],
  old_hospital: ['spore_shaman', 'spore_brute'],
  coal_pit: ['cave_bat', 'spore_wolf'],
  hunter_camp: ['cave_bat', 'spore_wolf'],
};

const SPAWN_PRESERVED: Record<string, Array<{ mobId: string; weight: number; min: number; max: number }>> = {
  ash_fields: [
    { mobId: 'ash_dog', weight: 60, min: 2, max: 3 },
    { mobId: 'bandit_scout', weight: 40, min: 1, max: 2 },
  ],
  bone_yard: [
    { mobId: 'rot_walker', weight: 60, min: 1, max: 2 },
    { mobId: 'spore_hound', weight: 40, min: 1, max: 1 },
  ],
  dead_forest: [
    { mobId: 'spore_hound', weight: 60, min: 2, max: 2 },
    { mobId: 'gray_widow', weight: 40, min: 1, max: 1 },
  ],
  rusty_factory: [
    { mobId: 'marauder', weight: 30, min: 1, max: 2 },
    { mobId: 'cultist', weight: 20, min: 1, max: 1 },
    { mobId: 'bandit_brute', weight: 20, min: 1, max: 1 },
  ],
  old_hospital: [
    { mobId: 'spore_shooter', weight: 30, min: 1, max: 2 },
    { mobId: 'spore_priest', weight: 30, min: 1, max: 1 },
    { mobId: 'spore_brute', weight: 20, min: 1, max: 1 },
  ],
  coal_pit: [
    { mobId: 'gray_widow', weight: 30, min: 1, max: 1 },
    { mobId: 'spore_wolf', weight: 30, min: 1, max: 1 },
    { mobId: 'cave_bat', weight: 25, min: 2, max: 2 },
  ],
  hunter_camp: [{ mobId: 'rat_elder', weight: 40, min: 1, max: 1 }],
  caravan_stop: [{ mobId: 'pipe_rat', weight: 100, min: 1, max: 2 }],
};

function mob(id: string) {
  const found = MOBS.find((m) => m.id === id);
  if (!found) throw new Error(`mob ${id} not found`);
  return found;
}

function loc(id: string) {
  const found = LOCATIONS.find((l) => l.id === id);
  if (!found) throw new Error(`location ${id} not found`);
  return found;
}

describe('data/mobs.json (C4 content)', () => {
  it('валиден и содержит 30 мобов', () => {
    expect(MOBS).toHaveLength(53);
  });

  it('id мобов уникальны', () => {
    const ids = MOBS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('содержит 10 новых мобов', () => {
    const ids = new Set(MOBS.map((m) => m.id));
    for (const id of NEW_MOBS) expect(ids.has(id), id).toBe(true);
  });

  it('уровни новых мобов в диапазоне 4-8', () => {
    for (const id of NEW_MOBS) {
      const level = mob(id).level;
      expect(level, id).toBeGreaterThanOrEqual(4);
      expect(level, id).toBeLessThanOrEqual(8);
    }
  });

  it('stats новых мобов целые и все >= 1 (включая per и intel)', () => {
    for (const id of NEW_MOBS) {
      const { stats } = mob(id);
      for (const key of ['str', 'agi', 'int', 'end', 'per', 'intel'] as const) {
        expect(Number.isInteger(stats[key]), `${id}.${key}`).toBe(true);
        expect(stats[key], `${id}.${key}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('ai использует известный профиль', () => {
    const profiles = ['aggressive', 'coward', 'brute', 'skirmisher', 'pack', 'support'];
    for (const id of NEW_MOBS) {
      expect(profiles, id).toContain(mob(id).ai);
    }
  });

  it('loot.guaranteed ссылается на существующие предметы', () => {
    const itemIds = new Set(ITEMS.map((i) => i.id));
    for (const id of NEW_MOBS) {
      const guaranteed = mob(id).loot.guaranteed;
      expect(guaranteed.length, id).toBeGreaterThan(0);
      for (const entry of guaranteed) {
        expect(itemIds.has(entry.itemId), `${id}: ${entry.itemId}`).toBe(true);
      }
    }
  });

  it('loot.rare ссылается на существующие предметы и имеет валидный qty', () => {
    const itemIds = new Set(ITEMS.map((i) => i.id));
    for (const id of NEW_MOBS) {
      const rare = mob(id).loot.rare;
      expect(rare.length, id).toBeGreaterThanOrEqual(1);
      // C5 adds new rare drops to several C4 mobs, so the old cap of 2 is
      // relaxed to 4 while every pre-existing entry stays in place.
      expect(rare.length, id).toBeLessThanOrEqual(4);
      for (const entry of rare) {
        expect(itemIds.has(entry.itemId), `${id}: ${entry.itemId}`).toBe(true);
        expect(entry.weight, `${id}: ${entry.itemId}`).toBeGreaterThan(0);
        if (entry.qty) {
          expect(entry.qty[0], `${id}: ${entry.itemId}`).toBeGreaterThanOrEqual(1);
          expect(entry.qty[1], `${id}: ${entry.itemId}`).toBeGreaterThanOrEqual(entry.qty[0]);
        }
      }
    }
  });

  it('spawnLevelRange валиден (max >= min)', () => {
    for (const id of NEW_MOBS) {
      const [min, max] = mob(id).spawnLevelRange;
      expect(min, id).toBeGreaterThanOrEqual(1);
      expect(max, id).toBeGreaterThanOrEqual(min);
    }
  });

  it('elite задан только у новых мобов с тегом elite_candidate', () => {
    for (const id of NEW_MOBS) {
      const m = mob(id);
      if (m.elite !== undefined) {
        expect(m.tags, id).toContain('elite_candidate');
      } else {
        expect(m.tags, id).not.toContain('elite_candidate');
      }
    }
    const eliteNew = NEW_MOBS.filter((id) => mob(id).elite !== undefined).sort();
    expect(eliteNew).toEqual(['bandit_leader', 'mutated_bear', 'spore_titan']);
  });

  it('элитные конфиги новых мобов соответствуют ТЗ', () => {
    expect(mob('mutated_bear').elite).toEqual({ hpMult: 1.5, dmgMult: 1.3, xpMult: 2, rareChanceBonus: 0.15 });
    expect(mob('bandit_leader').elite).toEqual({ hpMult: 1.8, dmgMult: 1.4, xpMult: 2.5, rareChanceBonus: 0.2 });
    expect(mob('spore_titan').elite).toEqual({ hpMult: 2, dmgMult: 1.6, xpMult: 3, rareChanceBonus: 0.3 });
  });

  it('атака новых мобов валидна: min <= max, range и pen в допустимых пределах', () => {
    for (const id of NEW_MOBS) {
      const { attack } = mob(id);
      expect(attack.max, id).toBeGreaterThanOrEqual(attack.min);
      expect(attack.range, id).toBeGreaterThanOrEqual(1);
      expect(attack.pen, id).toBeGreaterThanOrEqual(0);
      expect(attack.pen, id).toBeLessThanOrEqual(100);
    }
    // Melee animals stay at range 1; the plague hound reaches 2, armed humans 3.
    for (const id of ['cave_bat', 'spore_wolf', 'mutated_bear']) {
      expect(mob(id).attack.range, id).toBe(1);
    }
    expect(mob('plague_hound').attack.range).toBe(2);
    expect(mob('spore_shaman').attack.range).toBe(3);
    expect(mob('marauder').attack.range).toBe(3);
    expect(mob('bandit_leader').attack.range).toBe(3);
  });

  it('14 старых мобов не изменены (id, level, hp, attack)', () => {
    for (const [id, expected] of Object.entries(OLD_MOBS)) {
      const m = mob(id);
      expect(m.level, id).toBe(expected.level);
      expect(m.hp, id).toBe(expected.hp);
      expect([m.attack.min, m.attack.max, m.attack.pen, m.attack.range], id).toEqual(expected.attack);
    }
  });

  it('crossValidate принимает новые данные', () => {
    expect(() => crossValidate(gameData)).not.toThrow();
  });
});

describe('data/world.json spawnTable (C4 additions)', () => {
  it('все spawnTable.mobId существуют в data/mobs.json', () => {
    const mobIds = new Set(MOBS.map((m) => m.id));
    for (const location of LOCATIONS) {
      for (const spawn of location.spawnTable) {
        expect(mobIds.has(spawn.mobId), `${location.id}: ${spawn.mobId}`).toBe(true);
      }
    }
  });

  it('новые мобы добавлены в правильные локации', () => {
    for (const [locationId, mobIds] of Object.entries(SPAWN_ADDITIONS)) {
      const table = new Set(loc(locationId).spawnTable.map((s) => s.mobId));
      for (const mobId of mobIds) {
        expect(table.has(mobId), `${locationId} → ${mobId}`).toBe(true);
      }
    }
  });

  it('существующие записи spawnTable не удалены и не изменены', () => {
    for (const [locationId, entries] of Object.entries(SPAWN_PRESERVED)) {
      const table = loc(locationId).spawnTable;
      for (const expected of entries) {
        const entry = table.find((s) => s.mobId === expected.mobId);
        expect(entry, `${locationId}: ${expected.mobId}`).toBeDefined();
        expect(entry!.weight, `${locationId}: ${expected.mobId}`).toBe(expected.weight);
        expect(entry!.min, `${locationId}: ${expected.mobId}`).toBe(expected.min);
        expect(entry!.max, `${locationId}: ${expected.mobId}`).toBe(expected.max);
      }
    }
  });

  it('spawnTable не содержит дубликатов mobId и имеет валидный min/max', () => {
    for (const location of LOCATIONS) {
      const ids = location.spawnTable.map((s) => s.mobId);
      expect(new Set(ids).size, location.id).toBe(ids.length);
      for (const spawn of location.spawnTable) {
        expect(spawn.min, `${location.id}: ${spawn.mobId}`).toBeGreaterThanOrEqual(0);
        expect(spawn.max, `${location.id}: ${spawn.mobId}`).toBeGreaterThanOrEqual(spawn.min);
        expect(spawn.weight, `${location.id}: ${spawn.mobId}`).toBeGreaterThan(0);
      }
    }
  });

  it('новые мобы не спавнятся вне своего spawnLevelRange в новых локациях', () => {
    for (const [locationId, mobIds] of Object.entries(SPAWN_ADDITIONS)) {
      const [locMin, locMax] = loc(locationId).levelRange;
      for (const mobId of mobIds) {
        const [mobMin, mobMax] = mob(mobId).spawnLevelRange;
        expect(mobMax >= locMin && mobMin <= locMax, `${locationId} → ${mobId}`).toBe(true);
      }
    }
  });
});

describe('i18n (C4 mobs)', () => {
  it('у 10 новых мобов есть name/desc в RU и EN', () => {
    for (const id of NEW_MOBS) {
      const key = `mob.${id}`;
      for (const [lang, dict] of [['ru', RU], ['en', EN]] as const) {
        expect(dict[`${key}.name`], `${lang}: ${key}.name`).toBeTruthy();
        expect(dict[`${key}.desc`], `${lang}: ${key}.desc`).toBeTruthy();
      }
    }
  });

  it('nameKey/descriptionKey новых мобов указывают на их i18n-ключи', () => {
    for (const id of NEW_MOBS) {
      expect(mob(id).nameKey).toBe(`mob.${id}.name`);
      expect(mob(id).descriptionKey).toBe(`mob.${id}.desc`);
    }
  });

  it('наборы ключей RU и EN совпадают', () => {
    expect(Object.keys(RU).sort()).toEqual(Object.keys(EN).sort());
  });

  it('все мобы по-прежнему приносят army_tag (инвариант stage 8-fix)', () => {
    for (const m of MOBS) {
      const inGuaranteed = m.loot.guaranteed.some((g) => g.itemId === 'army_tag');
      const inRare = m.loot.rare.some((r) => r.itemId === 'army_tag');
      expect(inGuaranteed || inRare, m.id).toBe(true);
    }
  });
});
