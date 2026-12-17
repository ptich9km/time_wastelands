// v0.2-C5: item content — 20 new items (levels 4-8), shop stock updates and
// new mob rare loot. Data-only checks: schema, uniqueness, refs, prices and
// i18n parity.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData, crossValidate } from '../server/schemas/loader';
import type { Item } from '../server/schemas/items';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const ITEMS = gameData.items.items;
const SHOPS = gameData.shops.shops;
const MOBS = gameData.mobs.mobs;
const RU = gameData.i18n.ru;
const EN = gameData.i18n.en;

const NEW_WEAPONS = [
  'combat_shotgun',
  'assault_rifle',
  'hunting_rifle',
  'plasma_pistol',
  'minigun',
  'katana',
] as const;

const NEW_ARMOR = [
  'hitech_vest',
  'combat_helmet',
  'reinforced_pants',
  'titan_armor',
  'stalker_cloak',
] as const;

const NEW_CONSUMABLES = [
  'large_medkit',
  'super_stimpack',
  'universal_antidote',
] as const;

const NEW_AMMO = ['ammo_energy', 'ammo_ap'] as const;

const NEW_MISC = ['electronics', 'chemicals', 'rare_crystal', 'energy_cell'] as const;

// hitech_vest already existed before C5, so only these ids are brand new.
const ADDED_ITEMS = [
  ...NEW_WEAPONS,
  ...NEW_ARMOR.filter((id) => id !== 'hitech_vest'),
  ...NEW_CONSUMABLES,
  ...NEW_AMMO,
  ...NEW_MISC,
];

// Items that existed before C5: id -> price. Prices must not change.
// v0.57 balance pass: the three armor uniques below were intentionally
// repriced when their gates/values were moved onto the set curve
// (army_vest 280->150, spore_cloak 350->170, hitech_vest 2600->5800).
const OLD_ITEM_PRICES: Record<string, number> = {
  rusty_pipe: 45,
  hunting_knife: 90,
  fire_axe: 220,
  sawnoff: 450,
  army_pistol: 600,
  rusty_carbine: 900,
  sniper_rifle: 2400,
  machine_gun: 1800,
  leather_jacket: 80,
  canvas_pants: 50,
  worn_boots: 40,
  welder_mask: 120,
  army_vest: 150,
  spore_cloak: 170,
  hitech_vest: 5800,
  medkit: 30,
  bandage: 12,
  spore_antidote: 60,
  stimpack: 90,
  big_medkit: 150,
  stimulant: 110,
  ammo_light: 15,
  ammo_medium: 20,
  ammo_heavy: 30,
  scrap_metal: 8,
  rat_pelt: 15,
  spore_sample: 40,
  old_coin: 25,
  military_flashlight: 70,
  army_tag: 2,
};

function item(id: string): Item {
  const found = ITEMS.find((i) => i.id === id);
  if (!found) throw new Error(`item ${id} not found`);
  return found;
}

function weapon(id: string) {
  const found = item(id);
  if (found.type !== 'weapon') throw new Error(`${id} is not a weapon`);
  return found;
}

function armor(id: string) {
  const found = item(id);
  if (found.type !== 'armor') throw new Error(`${id} is not armor`);
  return found;
}

function consumable(id: string) {
  const found = item(id);
  if (found.type !== 'consumable') throw new Error(`${id} is not a consumable`);
  return found;
}

function ammo(id: string) {
  const found = item(id);
  if (found.type !== 'ammo') throw new Error(`${id} is not ammo`);
  return found;
}

function mob(id: string) {
  const found = MOBS.find((m) => m.id === id);
  if (!found) throw new Error(`mob ${id} not found`);
  return found;
}

function shop(id: string) {
  const found = SHOPS.find((s) => s.id === id);
  if (!found) throw new Error(`shop ${id} not found`);
  return found;
}

describe('data/items.json (C5 content)', () => {
  it('валиден и содержит 757 предметов', () => {
    // v0.32: +131 faction blueprint scrolls.
    // v0.38: +234 one-use scrolls for the generated high-level variants.
    expect(ITEMS.length).toBe(757);
    expect(() => crossValidate(gameData)).not.toThrow();
  });

  it('id предметов уникальны', () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('все новые id присутствуют ровно один раз', () => {
    for (const id of ADDED_ITEMS) {
      expect(ITEMS.filter((i) => i.id === id), id).toHaveLength(1);
    }
  });

  it('hitech_vest существует ровно один раз (не дубликат)', () => {
    const copies = ITEMS.filter((i) => i.id === 'hitech_vest');
    expect(copies).toHaveLength(1);
    expect(copies[0].type).toBe('armor');
    expect(armor('hitech_vest').slot).toBe('torso');
    expect(copies[0].price).toBe(5800);
  });

  it('все 6 новых оружий имеют валидную weaponCategory', () => {
    const valid = ['light', 'medium', 'heavy', 'sniper', 'melee', 'energy', 'flare'];
    for (const id of NEW_WEAPONS) {
      const w = weapon(id);
      expect(valid, id).toContain(w.weaponCategory);
      expect(w.slot, id).toBe('weapon');
      expect(w.damage.max, id).toBeGreaterThanOrEqual(w.damage.min);
      expect(w.range, id).toBeGreaterThanOrEqual(1);
      expect(w.apCost, id).toBeGreaterThanOrEqual(1);
    }
    expect(NEW_WEAPONS.map((id) => weapon(id).weaponCategory)).toEqual([
      'medium',
      'medium',
      'sniper',
      'energy',
      'heavy',
      'melee',
    ]);
  });

  it('все 5 новых броней имеют валидный slot и armor-зоны', () => {
    const valid = ['head', 'torso', 'jacket', 'legs', 'boots'];
    for (const id of NEW_ARMOR) {
      const a = armor(id);
      expect(valid, id).toContain(a.slot);
      expect(a.level, id).toBeGreaterThanOrEqual(1);
      for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
        expect(a.armor[zone], `${id}.${zone}`).toBeGreaterThanOrEqual(0);
      }
    }
    expect(NEW_ARMOR.map((id) => armor(id).slot)).toEqual([
      'torso',
      'head',
      'legs',
      'jacket',
      'jacket',
    ]);
  });

  it('все 3 новых расходника дают heal или cure', () => {
    for (const id of NEW_CONSUMABLES) {
      const c = consumable(id);
      const effective = c.effect.heal > 0 || c.effect.cure.length > 0 || (c.effect.durationRounds ?? 0) > 0;
      expect(effective, id).toBe(true);
    }
    expect(consumable('large_medkit').effect.heal).toBe(50);
    expect(consumable('super_stimpack').effect.heal).toBe(80);
    expect(consumable('universal_antidote').effect.cure).toEqual(['poison', 'bleed']);
  });

  it('все 2 новых патрона имеют ammoType и charges', () => {
    for (const id of NEW_AMMO) {
      const a = ammo(id);
      expect(['light', 'medium', 'heavy', 'energy'], id).toContain(a.ammoType);
      expect(a.charges, id).toBeGreaterThan(0);
      expect(a.damageBonus, id).toBeGreaterThanOrEqual(0);
    }
    expect(ammo('ammo_energy').ammoType).toBe('energy');
    expect(ammo('ammo_ap').ammoType).toBe('medium');
    expect(ammo('ammo_ap').damageBonus).toBe(5);
  });

  it('ammoType energy существует и используется плазменным пистолетом', () => {
    const energyAmmo = ITEMS.find((i) => i.type === 'ammo' && i.ammoType === 'energy');
    expect(energyAmmo?.id).toBe('ammo_energy');
    expect(weapon('plasma_pistol').ammoType).toBe('energy');
  });

  it('все новые misc валидны', () => {
    for (const id of NEW_MISC) {
      const m = item(id);
      expect(m.type, id).toBe('misc');
      expect(m.price, id).toBeGreaterThan(0);
      expect(m.tags.length, id).toBeGreaterThan(0);
    }
    expect(item('rare_crystal').rarity).toBe('epic');
    expect(item('electronics').tags).toContain('crafting');
    expect(item('chemicals').tags).toContain('crafting');
  });

  it('requirements.level новых предметов валиден', () => {
    for (const id of [...NEW_WEAPONS, ...NEW_ARMOR]) {
      const level = item(id).requirements.level;
      expect(level, id).toBeDefined();
      expect(level!, id).toBeGreaterThanOrEqual(1);
      // v0.28: equipment requirements are character levels up to 22.
      expect(level!, id).toBeLessThanOrEqual(22);
    }
    expect(armor('titan_armor').requirements).toEqual({ level: 22, str: 10, end: 15 });
    expect(armor('stalker_cloak').requirements).toEqual({ level: 19, agi: 8 });
  });

  it('цены растут с уровнем (выборка 3 уровней)', () => {
    // Level 4-5 gear stays in the 600-1000 band, level 6-7 in 1200-2000,
    // level 8 in 2500-3000.
    expect(item('combat_helmet').price).toBeGreaterThanOrEqual(600);
    expect(item('combat_helmet').price).toBeLessThanOrEqual(1000);
    expect(item('assault_rifle').price).toBeGreaterThan(item('combat_shotgun').price);
    expect(item('plasma_pistol').price).toBeGreaterThanOrEqual(1200);
    expect(item('plasma_pistol').price).toBeLessThanOrEqual(2000);
    expect(item('minigun').price).toBeGreaterThan(item('plasma_pistol').price);
    expect(item('titan_armor').price).toBeGreaterThanOrEqual(2500);
  });

  it('30 существующих предметов не изменены (id и price)', () => {
    for (const [id, price] of Object.entries(OLD_ITEM_PRICES)) {
      expect(item(id).price, id).toBe(price);
    }
    expect(ITEMS.filter((i) => OLD_ITEM_PRICES[i.id] !== undefined)).toHaveLength(30);
  });
});

describe('data/shops.json (C5 stock)', () => {
  it('все itemId магазинов существуют', () => {
    const itemIds = new Set(ITEMS.map((i) => i.id));
    for (const s of SHOPS) {
      for (const entry of s.stock) {
        expect(itemIds.has(entry.itemId), `${s.id}: ${entry.itemId}`).toBe(true);
      }
    }
  });

  it('rusty_key_shop содержит новые предметы и расширенный оружейный сток', () => {
    const stock = new Set(shop('rusty_key_shop').stock.map((e) => e.itemId));
    for (const id of [
      'combat_helmet',
      'reinforced_pants',
      'stalker_cloak',
      'combat_shotgun',
      'large_medkit',
      'ammo_energy',
      'rare_crystal',
    ]) {
      expect(stock.has(id), id).toBe(true);
    }
    // v0.98: energy/plasma/Gauss weapons are sold only as lab blueprints.
    expect(stock.has('plasma_pistol')).toBe(false);
    expect(shop('rusty_key_shop').stock.length).toBeGreaterThanOrEqual(5);
  });

  it('caravan_shop содержит новые предметы', () => {
    const stock = new Set(shop('caravan_shop').stock.map((e) => e.itemId));
    for (const id of ['combat_helmet', 'large_medkit', 'ammo_ap']) {
      expect(stock.has(id), id).toBe(true);
    }
    expect(shop('caravan_shop').stock.length).toBeGreaterThanOrEqual(3);
  });

  it('у магазинов нет дубликатов itemId', () => {
    for (const s of SHOPS) {
      const ids = s.stock.map((e) => e.itemId);
      expect(new Set(ids).size, s.id).toBe(ids.length);
    }
  });
});

describe('data/mobs.json (C5 loot)', () => {
  it('весь лут мобов ссылается на существующие предметы', () => {
    const itemIds = new Set(ITEMS.map((i) => i.id));
    for (const m of MOBS) {
      const all = [...m.loot.guaranteed, ...m.loot.rare];
      for (const entry of all) {
        expect(itemIds.has(entry.itemId), `${m.id}: ${entry.itemId}`).toBe(true);
      }
    }
  });

  it('mutated_bear получает hitech_vest с шансом 5%', () => {
    const entry = mob('mutated_bear').loot.rare.find((e) => e.itemId === 'hitech_vest');
    expect(entry).toBeDefined();
    expect(entry!.weight).toBe(5);
  });

  it('bandit_leader получает combat_shotgun 10% и assault_rifle 5%', () => {
    const rare = mob('bandit_leader').loot.rare;
    expect(rare.find((e) => e.itemId === 'combat_shotgun')?.weight).toBe(10);
    expect(rare.find((e) => e.itemId === 'assault_rifle')?.weight).toBe(5);
  });

  it('spore_titan получает hitech_vest 5% и rare_crystal 10%, но не готовый плазмер', () => {
    const rare = mob('spore_titan').loot.rare;
    expect(rare.find((e) => e.itemId === 'hitech_vest')?.weight).toBe(5);
    expect(rare.find((e) => e.itemId === 'plasma_pistol')).toBeUndefined();
    expect(rare.find((e) => e.itemId === 'rare_crystal')?.weight).toBe(10);
  });

  it('marauder, cultist и spore_brute получают свои новые дропы', () => {
    expect(
      mob('marauder').loot.rare.find((e) => e.itemId === 'combat_helmet')?.weight,
    ).toBe(10);
    expect(
      mob('cultist').loot.rare.find((e) => e.itemId === 'universal_antidote')?.weight,
    ).toBe(10);
    expect(
      mob('spore_brute').loot.rare.find((e) => e.itemId === 'titan_armor')?.weight,
    ).toBe(5);
  });

  it('существующий лут целевых мобов не удалён', () => {
    const expectations: Record<string, string[]> = {
      mutated_bear: ['army_vest', 'army_tag'],
      bandit_leader: ['army_vest', 'rusty_carbine'],
      spore_titan: ['stimpack'],
      marauder: ['ammo_light', 'army_tag'],
      cultist: ['stimpack', 'army_tag'],
      spore_brute: ['spore_cloak', 'army_tag'],
    };
    for (const [mobId, itemIds] of Object.entries(expectations)) {
      const rare = new Set(mob(mobId).loot.rare.map((e) => e.itemId));
      for (const id of itemIds) expect(rare.has(id), `${mobId}: ${id}`).toBe(true);
    }
  });
});

describe('i18n (C5 items)', () => {
  it('у всех новых предметов есть name/desc в RU и EN', () => {
    for (const id of ADDED_ITEMS) {
      for (const [lang, dict] of [['ru', RU], ['en', EN]] as const) {
        expect(dict[`item.${id}.name`], `${lang}: item.${id}.name`).toBeTruthy();
        expect(dict[`item.${id}.desc`], `${lang}: item.${id}.desc`).toBeTruthy();
      }
    }
  });

  it('nameKey/descriptionKey новых предметов указывают на их i18n-ключи', () => {
    for (const id of ADDED_ITEMS) {
      expect(item(id).nameKey).toBe(`item.${id}.name`);
      expect(item(id).descriptionKey).toBe(`item.${id}.desc`);
    }
  });

  it('наборы ключей RU и EN совпадают', () => {
    expect(Object.keys(RU).sort()).toEqual(Object.keys(EN).sort());
  });
});
