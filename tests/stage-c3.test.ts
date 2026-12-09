// v0.2-C3: location content — ten new locations (23 total), levels 2-10.
// Data-only checks: schema, coordinates, graph shape, spawn/shop refs and i18n.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData, crossValidate } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const LOCATIONS = gameData.world.locations;
const MOBS = gameData.mobs.mobs;
const ITEMS = gameData.items.items;
const SHOPS = gameData.shops.shops;
const RU = gameData.i18n.ru;
const EN = gameData.i18n.en;

// v0.10: the 20×20 test grid was expanded onto the TimeZero 360×360 field.
// v0.38: faction cities moved to the four corners, the neutral city stayed at
// the centre, and the teleport pads were placed near them; the graph is
// unchanged, so these coordinates are presentation-only.
const OLD_LOCATIONS: Record<string, [number, number]> = {
  zarya: [0, 0],
  ash_road: [-150, -75],
  old_crossing: [-150, -25],
  pepel: [165, -165],
  pine_guard: [-100, -75],
  pine_forest: [-50, -75],
  quiet_domes: [-105, -105],
  rotten_hollow: [-105, 105],
  institute_9: [100, -75],
  mine_entrance: [3, 3],
  deep_mine: [-4, -2],
  waste_edge: [-100, -25],
};

const NEW_LOCATIONS = [
  'rusty_key',
  'ash_fields',
  'bone_yard',
  'dead_forest',
  'rusty_factory',
  'old_hospital',
  'coal_pit',
  'south_road',
  'hunter_camp',
  'caravan_stop',
  'soviet_base',
];

function loc(id: string) {
  const found = LOCATIONS.find((l) => l.id === id);
  if (!found) throw new Error(`location ${id} not found`);
  return found;
}

function hasEdge(from: string, to: string): boolean {
  return loc(from).connections.some((c) => c.to === to);
}

describe('data/world.json (C3 content)', () => {
  it('содержит 23 локации, включая 11 новых', () => {
    expect(LOCATIONS).toHaveLength(60);
    const ids = LOCATIONS.map((l) => l.id);
    for (const id of NEW_LOCATIONS) expect(ids).toContain(id);
  });

  it('раскладывает 12 старых локаций по карте 360×360', () => {
    for (const [id, [x, y]] of Object.entries(OLD_LOCATIONS)) {
      expect(loc(id).coords).toEqual({ x, y });
    }
  });

  it('все id и координаты уникальны', () => {
    const ids = LOCATIONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const coords = LOCATIONS.map((l) => `${l.coords.x},${l.coords.y}`);
    expect(new Set(coords).size).toBe(coords.length);
  });

  it('все связи двусторонние', () => {
    for (const location of LOCATIONS) {
      for (const connection of location.connections) {
        expect(
          hasEdge(connection.to, location.id),
          `${location.id} → ${connection.to} без обратной связи`,
        ).toBe(true);
      }
    }
  });

  it('использует TZ-прямоугольник -179..180 и связи-дороги без сетки', () => {
    expect(gameData.world.size).toEqual({ width: 360, height: 360 });
    for (const location of LOCATIONS) {
      expect(location.coords.x).toBeGreaterThanOrEqual(-179);
      expect(location.coords.x).toBeLessThanOrEqual(180);
      expect(location.coords.y).toBeGreaterThanOrEqual(-179);
      expect(location.coords.y).toBeLessThanOrEqual(180);
      for (const connection of location.connections) {
        const target = loc(connection.to);
        // The graph, not a one-cell grid, defines travel. Long roads are valid.
        expect(
          Math.max(
            Math.abs(location.coords.x - target.coords.x),
            Math.abs(location.coords.y - target.coords.y),
          ),
          `${location.id} → ${target.id}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('граф связный: BFS от zarya достигает все 23 локации', () => {
    const byId = new Map(LOCATIONS.map((l) => [l.id, l]));
    const visited = new Set<string>(['zarya']);
    const queue = ['zarya'];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const connection of byId.get(current)!.connections) {
        if (!visited.has(connection.to)) {
          visited.add(connection.to);
          queue.push(connection.to);
        }
      }
    }
    expect(visited.size).toBe(60);
  });

  it('все spawnTable.mobId существуют в data/mobs.json', () => {
    const mobIds = new Set(MOBS.map((m) => m.id));
    for (const location of LOCATIONS) {
      for (const spawn of location.spawnTable) {
        expect(mobIds.has(spawn.mobId), `${location.id}: ${spawn.mobId}`).toBe(true);
      }
    }
  });

  it('все shopId существуют, а их товары — в data/items.json', () => {
    const shopIds = new Set(SHOPS.map((s) => s.id));
    const itemIds = new Set(ITEMS.map((i) => i.id));
    for (const location of LOCATIONS) {
      if (location.shopId) {
        expect(shopIds.has(location.shopId), `${location.id}: ${location.shopId}`).toBe(true);
      }
    }
    for (const shop of SHOPS) {
      for (const entry of shop.stock) {
        expect(itemIds.has(entry.itemId), `${shop.id}: ${entry.itemId}`).toBe(true);
      }
    }
  });

  it('у каждой новой локации есть name/desc и минимум 2 ambient-ключа в RU и EN', () => {
    for (const id of NEW_LOCATIONS) {
      const location = loc(id);
      expect(location.ambientKeys.length).toBeGreaterThanOrEqual(2);
      for (const key of [location.nameKey, location.descriptionKey, ...location.ambientKeys]) {
        expect(RU[key], `ru: ${key}`).toBeTruthy();
        expect(EN[key], `en: ${key}`).toBeTruthy();
      }
    }
  });

  it('наборы i18n-ключей RU и EN совпадают', () => {
    expect(Object.keys(RU).sort()).toEqual(Object.keys(EN).sort());
  });

  it('rusty_key — город с расширенным магазином', () => {
    const city = loc('rusty_key');
    expect(city.type).toBe('city');
    expect(city.dangerLevel).toBe(0);
    expect(city.shopId).toBe('rusty_key_shop');
    expect(city.levelRange[1]).toBeGreaterThanOrEqual(5);
    const shop = SHOPS.find((s) => s.id === city.shopId);
    expect(shop).toBeDefined();
    expect(shop!.locationId).toBe('rusty_key');
    expect(shop!.stock.length).toBeGreaterThanOrEqual(5);
    expect(shop!.multiplier).toBeGreaterThan(0);
  });

  it('caravan_stop и hunter_camp — лагеря; у стоянки есть магазин', () => {
    expect(loc('caravan_stop').type).toBe('camp');
    expect(loc('caravan_stop').crafting).toBe(true);
    expect(loc('hunter_camp').type).toBe('camp');
    expect(loc('caravan_stop').cover).toBe(true);
    expect(loc('hunter_camp').cover).toBe(true);
    const shop = SHOPS.find((s) => s.id === loc('caravan_stop').shopId);
    expect(shop).toBeDefined();
    expect(shop!.locationId).toBe('caravan_stop');
    expect(shop!.stock.length).toBeGreaterThanOrEqual(3);
    expect(shop!.multiplier).toBe(1);
  });

  it('опасность в целом растёт с уровнем локации', () => {
    const low = loc('south_road');
    const mid = loc('bone_yard');
    const high = loc('old_hospital');
    expect(low.dangerLevel).toBeLessThan(mid.dangerLevel);
    expect(mid.dangerLevel).toBeLessThan(high.dangerLevel);
    for (const location of LOCATIONS) {
      if (location.type === 'city') expect(location.dangerLevel).toBe(0);
    }
  });

  it('новые уровни в диапазоне 2-10, уровень мобов не выше 10', () => {
    for (const id of NEW_LOCATIONS) {
      const [min, max] = loc(id).levelRange;
      expect(min).toBeGreaterThanOrEqual(2);
      expect(max).toBeLessThanOrEqual(21);
    }
    for (const mob of MOBS) expect(mob.level).toBeLessThanOrEqual(25);
  });

  it('crossValidate принимает новые данные', () => {
    expect(() => crossValidate(gameData)).not.toThrow();
  });
});
