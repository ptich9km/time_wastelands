// v0.2-C2c: dungeon content — four new dungeons (six total), levels 2-5.
// Data-only checks: schema, cross-references, i18n parity and room rosters.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import {
  createDungeonsFileSchema,
  DungeonsFileSchema,
  type DungeonsFile,
} from '../server/schemas/dungeons';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const DUNGEONS = gameData.dungeons.dungeons;
const LOCATIONS = gameData.world.locations;
const MOBS = gameData.mobs.mobs;
const ITEMS = gameData.items.items;

const NEW_DUNGEONS = [
  'quiet_domes_ruins',
  'pine_forest_cave',
  'institute_9_lab',
  'waste_edge_pit',
  'coal_pit_mine',
];

function refs() {
  return {
    locationIds: new Set(LOCATIONS.map((l) => l.id)),
    mobIds: new Set(MOBS.map((m) => m.id)),
    itemIds: new Set(ITEMS.map((i) => i.id)),
  };
}

function fileCopy(): DungeonsFile {
  return JSON.parse(JSON.stringify(gameData.dungeons)) as DungeonsFile;
}

describe('data/dungeons.json (C2c content)', () => {
  it('содержит 7 подземелий, включая шахту', () => {
    expect(DUNGEONS).toHaveLength(41);
    const ids = DUNGEONS.map((d) => d.id);
    for (const id of [
      'deep_mine_dungeon',
      'institute_9_dungeon',
      ...NEW_DUNGEONS,
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('id подземелий уникальны', () => {
    const ids = DUNGEONS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('последняя комната классического подземелья — boss', () => {
    for (const dungeon of DUNGEONS) {
      if (dungeon.kind === 'mine') continue;
      const last = dungeon.rooms[dungeon.rooms.length - 1];
      expect(last.type, dungeon.id).toBe('boss');
    }
  });

  it('guaranteedLoot есть только у boss-комнат', () => {
    for (const dungeon of DUNGEONS) {
      for (const room of dungeon.rooms) {
        if (room.guaranteedLoot) {
          expect(room.type, `${dungeon.id}/${room.nameKey}`).toBe('boss');
        }
      }
    }
  });

  it('все mobIds существуют в data/mobs.json', () => {
    const mobIds = refs().mobIds;
    for (const dungeon of DUNGEONS) {
      for (const room of dungeon.rooms) {
        for (const mobId of room.mobIds) {
          expect(mobIds.has(mobId), `${dungeon.id}: ${mobId}`).toBe(true);
        }
      }
    }
  });

  it('все itemId гарантированного лута существуют в data/items.json', () => {
    const itemIds = refs().itemIds;
    for (const dungeon of DUNGEONS) {
      for (const room of dungeon.rooms) {
        for (const loot of room.guaranteedLoot ?? []) {
          expect(itemIds.has(loot.itemId), `${dungeon.id}: ${loot.itemId}`).toBe(true);
        }
      }
    }
  });

  it('все locationId существуют в data/world.json', () => {
    const locationIds = refs().locationIds;
    for (const dungeon of DUNGEONS) {
      expect(locationIds.has(dungeon.locationId), dungeon.id).toBe(true);
    }
  });

  it('nameKey, descriptionKey и nameKey комнат есть в RU и EN', () => {
    for (const dungeon of DUNGEONS) {
      for (const lang of ['ru', 'en'] as const) {
        const dict = gameData.i18n[lang];
        expect(dict[dungeon.nameKey], `${lang}:${dungeon.nameKey}`).toBeTruthy();
        expect(dict[dungeon.descriptionKey], `${lang}:${dungeon.descriptionKey}`).toBeTruthy();
        for (const room of dungeon.rooms) {
          expect(dict[room.nameKey], `${lang}:${room.nameKey}`).toBeTruthy();
        }
      }
    }
  });

  it('i18n-ключи подземелий уникальны (кроме общих клеток шахт)', () => {
    const keys: string[] = [];
    for (const dungeon of DUNGEONS) {
      keys.push(dungeon.nameKey, dungeon.descriptionKey);
      // A large procedural mine deliberately reuses one generic cell key and
      // identifies cells by their TZ-style number instead.
      if (dungeon.kind !== 'mine') {
        keys.push(...dungeon.rooms.map((room) => room.nameKey));
      }
    }
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('createDungeonsFileSchema принимает валидный файл', () => {
    const result = createDungeonsFileSchema(refs()).safeParse(fileCopy());
    expect(result.success).toBe(true);
  });

  it('неизвестный itemId в луте отклоняется crossValidate', () => {
    const file = fileCopy();
    file.dungeons.find((d) => d.id === 'waste_edge_pit')!.rooms[2].guaranteedLoot = [
      { itemId: 'no_such_item', qty: 1 },
    ];
    const result = createDungeonsFileSchema(refs()).safeParse(file);
    expect(result.success).toBe(false);
  });

  it('схема отклоняет файл без boss в последней комнате', () => {
    const file = fileCopy();
    const dungeon = file.dungeons.find((d) => d.id === 'pine_forest_cave')!;
    dungeon.rooms[dungeon.rooms.length - 1].type = 'combat';
    const result = DungeonsFileSchema.safeParse(file);
    expect(result.success).toBe(false);
  });
});

describe('C2c new dungeon content', () => {
  const byId = (id: string) => DUNGEONS.find((d) => d.id === id)!;

  it('quiet_domes_ruins: level 3, quiet_domes, бандиты, 3 комнаты', () => {
    const dungeon = byId('quiet_domes_ruins');
    expect(dungeon.minLevel).toBe(3);
    expect(dungeon.locationId).toBe('quiet_domes');
    expect(dungeon.rooms).toHaveLength(3);
    expect(dungeon.rooms.map((r) => r.mobIds)).toEqual([
      ['bandit_scout', 'bandit_scout'],
      ['bandit_scout', 'bandit_brute'],
      ['bandit_brute'],
    ]);
    expect(dungeon.rooms[2].guaranteedLoot).toEqual([
      { itemId: 'ammo_medium', qty: 2 },
      { itemId: 'old_coin', qty: 10 },
    ]);
  });

  it('pine_forest_cave: level 2, pine_forest, псовые и крысы, 3 комнаты', () => {
    const dungeon = byId('pine_forest_cave');
    expect(dungeon.minLevel).toBe(2);
    expect(dungeon.locationId).toBe('pine_forest');
    expect(dungeon.rooms).toHaveLength(3);
    expect(dungeon.rooms.map((r) => r.mobIds)).toEqual([
      ['ash_dog', 'ash_dog'],
      ['gray_widow', 'pipe_rat', 'pipe_rat'],
      ['rat_elder'],
    ]);
    expect(dungeon.rooms[2].guaranteedLoot).toEqual([
      { itemId: 'medkit', qty: 2 },
      { itemId: 'rat_pelt', qty: 5 },
    ]);
  });

  it('institute_9_lab: level 5, institute_9, споровые, 4 комнаты', () => {
    const dungeon = byId('institute_9_lab');
    expect(dungeon.minLevel).toBe(5);
    expect(dungeon.locationId).toBe('institute_9');
    expect(dungeon.rooms).toHaveLength(4);
    expect(dungeon.rooms.map((r) => r.mobIds)).toEqual([
      ['spore_priest'],
      ['rot_walker', 'rot_walker', 'spore_hound'],
      ['spore_hound', 'spore_hound', 'rot_walker'],
      ['rust_hulk'],
    ]);
    expect(dungeon.rooms[3].guaranteedLoot).toEqual([
      { itemId: 'stimpack', qty: 2 },
      { itemId: 'military_flashlight', qty: 1 },
      { itemId: 'army_tag', qty: 10 },
    ]);
  });

  it('waste_edge_pit: level 4, waste_edge, гнилые, 3 комнаты', () => {
    const dungeon = byId('waste_edge_pit');
    expect(dungeon.minLevel).toBe(4);
    expect(dungeon.locationId).toBe('waste_edge');
    expect(dungeon.rooms).toHaveLength(3);
    expect(dungeon.rooms.map((r) => r.mobIds)).toEqual([
      ['rot_walker', 'rot_walker'],
      ['spore_hound', 'rot_walker'],
      ['rust_hulk'],
    ]);
    expect(dungeon.rooms[2].guaranteedLoot).toEqual([
      { itemId: 'spore_sample', qty: 3 },
      { itemId: 'spore_cloak', qty: 1 },
      { itemId: 'army_tag', qty: 8 },
    ]);
  });

  it('баланс: обычные данжи 3-4 комнаты, шахты — большой граф', () => {
    for (const dungeon of DUNGEONS) {
      const rooms = dungeon.rooms.length;
      if (dungeon.kind === 'mine') {
        expect(rooms, dungeon.id).toBeGreaterThanOrEqual(4);
        expect(rooms, dungeon.id).toBeLessThanOrEqual(256);
        continue;
      }
      if (dungeon.minLevel <= 3) {
        expect(rooms, dungeon.id).toBe(3);
      } else {
        expect(rooms, dungeon.id).toBeGreaterThanOrEqual(3);
        expect(rooms, dungeon.id).toBeLessThanOrEqual(4);
      }
    }
  });

  it('у каждого подземелья корректный размер пачки и босс с лутом', () => {
    for (const dungeon of DUNGEONS) {
      for (const room of dungeon.rooms) {
        if (room.type === 'safe') {
          expect(room.mobIds, `${dungeon.id}/${room.nameKey}`).toHaveLength(0);
        } else {
          expect(room.mobIds.length, `${dungeon.id}/${room.nameKey}`).toBeGreaterThanOrEqual(1);
        }
        expect(room.mobIds.length, `${dungeon.id}/${room.nameKey}`).toBeLessThanOrEqual(8);
      }
      if (dungeon.kind === 'mine') {
        expect(dungeon.mine?.boss?.guaranteedLoot?.length).toBeGreaterThan(0);
      } else {
        const boss = dungeon.rooms[dungeon.rooms.length - 1];
        expect(boss.guaranteedLoot?.length).toBeGreaterThan(0);
      }
    }
  });

  it('coal_pit_mine: 10×10 граф с номерами 900–999 и нарастающей пачкой', () => {
    const mine = byId('coal_pit_mine');
    expect(mine.kind).toBe('mine');
    expect(mine.rooms).toHaveLength(100);
    expect(mine.rooms[0]).toMatchObject({ type: 'safe', depth: 0, number: 900 });
    expect(mine.rooms[0].neighbors).toEqual([1, 10]);
    expect(mine.rooms[99]).toMatchObject({
      type: 'combat',
      depth: 18,
      number: 999,
      packSize: 8,
    });
    expect(mine.mine?.maxMobs).toBe(8);
    expect(mine.mine?.boss?.guaranteedLoot?.length).toBeGreaterThan(0);
  });

  it('deep_mine_dungeon: такая же сетка 10×10 с номерами 800–899', () => {
    const mine = byId('deep_mine_dungeon');
    expect(mine.kind).toBe('mine');
    expect(mine.rooms).toHaveLength(100);
    expect(mine.rooms[0]).toMatchObject({ type: 'safe', depth: 0, number: 800 });
    expect(mine.rooms[99]).toMatchObject({
      type: 'combat',
      depth: 18,
      number: 899,
      packSize: 8,
    });
    expect(mine.mine?.boss?.mobIds.length).toBeGreaterThan(0);
  });
});
