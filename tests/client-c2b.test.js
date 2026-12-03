// v0.2-C2b-fix: client-side helpers — no DOM needed, so plain node tests.
// The catalog now comes from GET /api/dungeons; these checks pin the pure
// parts: level filtering for every dungeon of a location and name lookup.

import { describe, it, expect } from 'vitest';
import {
  availableDungeons,
  dungeonNameKey,
  dungeonsAt,
  getDungeonDef,
} from '../client/js/dungeon-catalog.js';
import { DUNGEON_ERRORS } from '../client/js/screens/dungeon.js';

const CATALOG = [
  {
    id: 'deep_mine_dungeon',
    nameKey: 'dungeon.deep_mine.name',
    descriptionKey: 'dungeon.deep_mine.desc',
    locationId: 'mine_entrance',
    minLevel: 2,
    roomsCount: 3,
    bossNameKey: 'dungeon.deep_mine.boss',
  },
  {
    id: 'second_mine_dungeon',
    nameKey: 'dungeon.second.name',
    descriptionKey: 'dungeon.second.desc',
    locationId: 'mine_entrance',
    minLevel: 5,
    roomsCount: 2,
    bossNameKey: 'dungeon.second.boss',
  },
  {
    id: 'institute_9_dungeon',
    nameKey: 'dungeon.institute_9.name',
    descriptionKey: 'dungeon.institute_9.desc',
    locationId: 'rotten_hollow',
    minLevel: 4,
    roomsCount: 3,
    bossNameKey: 'dungeon.institute_9.boss',
  },
];

describe('availableDungeons', () => {
  it('локация с двумя подземельями → две кнопки при достаточном уровне', () => {
    expect(availableDungeons(CATALOG, 'mine_entrance', 10)).toHaveLength(2);
  });

  it('уровень фильтрует каждое подземелье отдельно', () => {
    const ids = availableDungeons(CATALOG, 'mine_entrance', 3).map((d) => d.id);
    expect(ids).toEqual(['deep_mine_dungeon']);
  });

  it('низкий уровень → пусто', () => {
    expect(availableDungeons(CATALOG, 'mine_entrance', 1)).toEqual([]);
  });

  it('другая локация не показывает чужие подземелья', () => {
    expect(availableDungeons(CATALOG, 'zarya', 10)).toEqual([]);
  });
});

describe('catalog lookup', () => {
  it('dungeonsAt возвращает все подземелья локации', () => {
    expect(dungeonsAt(CATALOG, 'rotten_hollow').map((d) => d.id)).toEqual([
      'institute_9_dungeon',
    ]);
  });

  it('dungeonNameKey по dungeonId проваленного забега', () => {
    expect(dungeonNameKey(CATALOG, 'institute_9_dungeon')).toBe('dungeon.institute_9.name');
  });

  it('неизвестный dungeonId → null, getDungeonDef → null', () => {
    expect(dungeonNameKey(CATALOG, 'gone')).toBeNull();
    expect(getDungeonDef(CATALOG, 'gone')).toBeNull();
  });
});

describe('dungeon error codes', () => {
  it('DUNGEON_ERRORS содержит no_character и already_completed', () => {
    expect(DUNGEON_ERRORS.has('no_character')).toBe(true);
    expect(DUNGEON_ERRORS.has('already_completed')).toBe(true);
    expect(DUNGEON_ERRORS.has('active_battle')).toBe(true);
    expect(DUNGEON_ERRORS.has('not_adjacent')).toBe(true);
    expect(DUNGEON_ERRORS.has('not_at_entrance')).toBe(true);
  });
});
