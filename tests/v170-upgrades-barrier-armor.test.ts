// v1.70: family-specific weapon upgrades, lobbed projectiles over low cover,
// the player-only holographic barrier, and torso armor plates.

import { afterEach, beforeEach, describe, expect, it, beforeAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import {
  addItem,
  equipItem,
  getInventory,
} from '../server/db/inventory-repo';
import { characterRoutes } from '../server/api/character';
import { inventoryRoutes } from '../server/api/inventory';
import { loadGameData, type GameData } from '../server/schemas/loader';
import type { ArmorItem, Item, WeaponItem } from '../server/schemas/items';
import { loadI18n, setI18n } from '../server/i18n';
import {
  effectiveWeapon,
  weaponAccuracyBonus,
  type ItemCondition,
} from '../server/game/items/condition';
import {
  upgradeSpecsFor,
  weaponUpgradeFamily,
} from '../server/game/items/upgrades';
import {
  armorPlateBonuses,
  armorPlatesFromCondition,
} from '../server/game/items/armor-plates';
import { effectiveItemForDisplay } from '../server/game/items/display';
import { getRadiationProtection } from '../server/game/entities/radiation';
import { hasProjectilePath } from '../server/game/battle/los';
import type { BattleState, Obstacle, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { applyAction, runEnemyTurn } from '../server/game/battle/engine';
import { decideMobAction } from '../server/game/battle/ai';
import { buildPlayerParticipant } from '../server/game/battle/start';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const allItems = gameData.items.items;
const mobs = gameData.mobs.mobs;
const NOW = '2026-01-01T00:00:00.000Z';

function itemOf(id: string): Item {
  const item = allItems.find((entry) => entry.id === id);
  if (!item) throw new Error(`missing item ${id}`);
  return item;
}

function weaponOf(id: string): WeaponItem {
  const item = itemOf(id);
  if (item.type !== 'weapon') throw new Error(`${id} is not a weapon`);
  return item;
}

function armorOf(id: string): ArmorItem {
  const item = itemOf(id);
  if (item.type !== 'armor') throw new Error(`${id} is not armor`);
  return item;
}

function throwableOf(id: string): Extract<Item, { type: 'throwable' }> {
  const item = itemOf(id);
  if (item.type !== 'throwable') throw new Error(`${id} is not throwable`);
  return item;
}

function condition(over: Partial<ItemCondition> = {}): ItemCondition {
  return {
    current: 100,
    max: 100,
    base: 100,
    accuracy: 0,
    magazine: 0,
    range: 0,
    damage: 0,
    ...over,
  };
}

let app: FastifyInstance;
let baseUrl: string;

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

beforeEach(async () => {
  app = Fastify();
  app.decorate('db', openDb(':memory:'));
  app.decorate('gameData', gameData as GameData);
  await app.register(characterRoutes);
  await app.register(inventoryRoutes);
  await app.listen({ port: 0 });
  const addr = app.server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  createCharacter(app.db, {
    name: 'Мастер',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(app.db, { id: 1, money: 100000 });
  addItem(app.db, 'scrap_metal', 100);
  addItem(app.db, 'polymer', 100);
  // v1.86: gate 7+ and 15+ items upgrade with band materials.
  addItem(app.db, 'steel_ingot', 100);
  addItem(app.db, 'heavy_alloy', 100);
});

afterEach(async () => {
  await app.close();
  app.db.close();
});

const post = (url: string, payload: unknown) =>
  fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

interface ApiInventoryEntry {
  inventoryId: number;
  upgradeOptions: Array<{
    stat: string;
    variant?: string;
    level: number;
    maxLevel: number;
    unit: string;
  }>;
  armorPlates: Array<{
    slot: number;
    material: string | null;
    zone: string | null;
  }>;
  armorPlateCosts: unknown[];
  item: {
    damage: { min: number; max: number };
    armor: Record<string, number>;
    energyArmor: Record<string, number>;
    radiationProtection?: number;
  };
}

interface ApiInventoryResponse {
  items: ApiInventoryEntry[];
  character: { money: number };
}

async function inventoryEntry(inventoryId: number): Promise<ApiInventoryEntry> {
  const res = await fetch(`${baseUrl}/api/inventory`);
  expect(res.status).toBe(200);
  const data = (await res.json()) as ApiInventoryResponse;
  return data.items.find((entry) => entry.inventoryId === inventoryId)!;
}

describe('v1.70 weapon upgrade families', () => {
  it('classifies weapons into melee, launcher, laser, plasma and firearm families', () => {
    expect(weaponUpgradeFamily(weaponOf('katana'))).toBe('melee');
    expect(weaponUpgradeFamily(weaponOf('rpg7'))).toBe('launcher');
    expect(weaponUpgradeFamily(weaponOf('energy_pistol'))).toBe('laser');
    expect(weaponUpgradeFamily(weaponOf('plasma_pistol'))).toBe('plasma');
    expect(weaponUpgradeFamily(weaponOf('ak74'))).toBe('firearm');
    expect(weaponUpgradeFamily(weaponOf('gauss_rifle'))).toBe('firearm');
    expect(weaponUpgradeFamily(weaponOf('flare_pistol'))).toBe('firearm');

    expect(upgradeSpecsFor(weaponOf('katana')).map((s) => s.stat)).toEqual(['damage']);
    expect(upgradeSpecsFor(weaponOf('rpg7')).map((s) => s.stat)).toEqual(['range']);
    expect(
      upgradeSpecsFor(weaponOf('energy_pistol')).map((s) => `${s.stat}:${s.variant ?? ''}`),
    ).toEqual(['magazine:', 'range:', 'special:damage', 'special:range']);
    expect(
      upgradeSpecsFor(weaponOf('plasma_pistol')).map((s) => `${s.stat}:${s.variant ?? ''}`),
    ).toEqual(['magazine:', 'range:', 'special:range', 'special:damage']);
    expect(
      upgradeSpecsFor(weaponOf('ak74')).map((s) => s.stat).sort(),
    ).toEqual(['accuracy', 'magazine', 'range']);
  });

  it('applies only family-valid upgrades to effective weapon stats', () => {
    const laser = weaponOf('energy_pistol');
    const laserRange = effectiveWeapon(
      laser,
      condition({ accuracy: 3, range: 1, magazine: 2 }),
      config.itemCondition,
    );
    expect(laserRange.range).toBe(laser.range + 1 + 3);
    expect(laserRange.charges).toBe((laser.charges ?? 0) + 2);
    expect(laserRange.damage).toEqual(laser.damage);
    // Range lens stored in accuracy must never become hit chance for an energy gun.
    expect(
      weaponAccuracyBonus(
        condition({ accuracy: 3 }),
        config.itemCondition,
        laser,
      ),
    ).toBe(0);

    const laserDamage = effectiveWeapon(
      laser,
      condition({ damage: 3, range: 1 }),
      config.itemCondition,
    );
    expect(laserDamage.damage.min).toBeGreaterThan(laser.damage.min);
    expect(laserDamage.damage.max).toBeGreaterThan(laser.damage.max);
    expect(laserDamage.range).toBe(laser.range + 1);

    const launcher = weaponOf('rpg7');
    const launcherUp = effectiveWeapon(
      launcher,
      condition({ accuracy: 3, magazine: 3, range: 2, damage: 3 }),
      config.itemCondition,
    );
    expect(launcherUp.range).toBe(launcher.range + 2);
    expect(launcherUp.charges).toBe(1);
    expect(launcherUp.damage).toEqual(launcher.damage);
    expect(
      weaponAccuracyBonus(condition({ accuracy: 3 }), config.itemCondition, launcher),
    ).toBe(0);

    const gun = weaponOf('ak74');
    expect(
      weaponAccuracyBonus(condition({ accuracy: 3 }), config.itemCondition, gun),
    ).toBe(3 * config.itemCondition.upgrades.accuracyPerLevel);

    const melee = weaponOf('katana');
    const meleeUp = effectiveWeapon(
      melee,
      condition({ damage: 2, range: 3, magazine: 3, accuracy: 3 }),
      config.itemCondition,
    );
    expect(meleeUp.damage.min).toBeGreaterThan(melee.damage.min);
    expect(meleeUp.range).toBe(melee.range);
  });

  it('locks laser lens to one variant and offers three max levels', async () => {
    const row = addItem(app.db, 'energy_pistol', 1, null, [], true);
    let entry = await inventoryEntry(row.id);
    const special = entry.upgradeOptions.filter(
      (option) => option.stat === 'special',
    );
    expect(special.map((option) => option.variant).sort()).toEqual([
      'damage',
      'range',
    ]);
    expect(entry.upgradeOptions.every((option) => option.maxLevel === 3)).toBe(true);

    const damage1 = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'special',
      variant: 'damage',
    });
    expect(damage1.status, await damage1.clone().text()).toBe(200);
    expect((await damage1.json()).level).toBe(1);

    entry = await inventoryEntry(row.id);
    expect(
      entry.upgradeOptions
        .filter((option) => option.stat === 'special')
        .map((option) => option.variant),
    ).toEqual(['damage']);
    expect(entry.item.damage.max).toBeGreaterThan(
      effectiveWeapon(
        weaponOf('energy_pistol'),
        condition(),
        config.itemCondition,
      ).damage.max,
    );

    const locked = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'special',
      variant: 'range',
    });
    expect(locked.status).toBe(400);
    expect(((await locked.json()) as { error: string }).error).toBe('variant_locked');

    for (let level = 2; level <= 3; level += 1) {
      const res = await post('/api/inventory/upgrade', {
        inventoryId: row.id,
        stat: 'special',
        variant: 'damage',
      });
      expect(res.status).toBe(200);
      expect((await res.json()).level).toBe(level);
    }
    const maxed = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'special',
      variant: 'damage',
    });
    expect(maxed.status).toBe(400);
    expect(((await maxed.json()) as { error: string }).error).toBe('max_level');
  });

  it('offers launchers only a scope and gives scopes three levels', async () => {
    const row = addItem(app.db, 'rpg7', 1, null, [], true);
    const entry = await inventoryEntry(row.id);
    expect(entry.upgradeOptions).toHaveLength(1);
    expect(entry.upgradeOptions[0]).toMatchObject({
      stat: 'range',
      maxLevel: 3,
      unit: 'flat',
    });
    const bad = await post('/api/inventory/upgrade', {
      inventoryId: row.id,
      stat: 'magazine',
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe('not_upgradable');

    const gun = addItem(app.db, 'ak74', 1, null, [], true);
    for (let level = 1; level <= 3; level += 1) {
      const res = await post('/api/inventory/upgrade', {
        inventoryId: gun.id,
        stat: 'range',
      });
      expect(res.status).toBe(200);
      expect((await res.json()).level).toBe(level);
    }
    const maxed = await post('/api/inventory/upgrade', {
      inventoryId: gun.id,
      stat: 'range',
    });
    expect(maxed.status).toBe(400);
  });
});

describe('v1.70 projectile path over low cover', () => {
  const base = {
    mapWidth: 8,
    mapHeight: 8,
  };
  const obstacle = (
    type: Obstacle['type'],
    q: number,
    r: number,
    over: Partial<Obstacle> = {},
  ): Obstacle => ({
    hex: { q, r },
    type,
    blocksLos: ['wall', 'tree', 'rock', 'small_building'].includes(type),
    blocksMove: type !== 'bush',
    blocksMelee: !['crate', 'bush'].includes(type),
    ...over,
  });

  it('flies over rock/crate/tree/bush and stops at wall/barricade/building/holo barrier', () => {
    const from = { q: 1, r: 3 };
    const to = { q: 5, r: 3 };
    for (const type of ['rock', 'crate', 'tree', 'bush'] as const) {
      expect(
        hasProjectilePath({
          ...base,
          from,
          to,
          obstacles: [obstacle(type, 3, 3)],
        }),
        type,
      ).toBe(true);
    }
    for (const type of ['wall', 'barricade', 'small_building', 'holo_barrier'] as const) {
      expect(
        hasProjectilePath({
          ...base,
          from,
          to,
          obstacles: [obstacle(type, 3, 3)],
        }),
        type,
      ).toBe(false);
    }
  });

  function stateWith(
    obstacles: Obstacle[],
    playerOver: Partial<Participant> = {},
  ): BattleState {
    const player: Participant = {
      id: 'player',
      kind: 'player',
      refId: '1',
      stats: { str: 5, agi: 5, int: 3, end: 3, per: 10, intel: 0 },
      hp: 200,
      hpMax: 200,
      zoneHp: initialZoneHp(200),
      ap: 21,
      apMax: 21,
      hex: { q: 1, r: 3 },
      position: 'stand',
      facing: 0,
      equipment: {
        weaponId: 'rusty_pipe',
        armor: { head: null, torso: null, arms: null, legs: null },
      },
      effects: [],
      characterName: 'Test',
      ...playerOver,
    };
    const def = mobs.find((mob) => mob.id === 'pipe_rat')!;
    const mob: Participant = {
      id: 'mob_1',
      kind: 'mob',
      refId: def.id,
      stats: { ...def.stats },
      hp: 50,
      hpMax: 50,
      zoneHp: initialZoneHp(50),
      ap: 4,
      apMax: 4,
      hex: { q: 5, r: 3 },
      position: 'stand',
      facing: 0,
      equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
      effects: [],
      mobLevel: def.level,
      mobNameKey: def.nameKey,
    };
    return {
      id: '11111111-1111-4111-8111-111111111111',
      round: 2,
      status: 'active',
      phase: 'player_turn',
      map: { width: 8, height: 8, obstacles },
      participants: [player, mob],
      turnOrder: ['player', 'mob_1'],
      currentActorId: 'player',
      log: [],
      context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
      healLimit: { current: 50, max: 97, regenPerRound: 13 },
      createdAt: NOW,
      updatedAt: NOW,
    };
  }

  it('lets thrown grenades fly over rock/crate but not wall/barricade', () => {
    const inventory = [{ id: 1, itemId: 'grenade_f1', qty: 1 }] as never;
    for (const type of ['rock', 'crate'] as const) {
      const result = applyAction({
        state: stateWith([obstacle(type, 3, 3)]),
        action: { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 4, r: 3 } },
        config,
        items: allItems,
        mobs,
        inventory,
        rng: () => 0,
        lang: 'ru',
      });
      expect(result.ok, type).toBe(true);
    }
    for (const type of ['wall', 'barricade'] as const) {
      const result = applyAction({
        state: stateWith([obstacle(type, 3, 3)]),
        action: { type: 'throw', itemId: 'grenade_f1', inventoryId: 1, to: { q: 4, r: 3 } },
        config,
        items: allItems,
        mobs,
        inventory,
        rng: () => 0,
        lang: 'ru',
      });
      expect(result).toMatchObject({ ok: false, error: 'no_line_of_sight' });
    }
  });

  it('lets a rocket fly over rock but not wall/barricade', () => {
    const rocketState = (type: Obstacle['type']) =>
      stateWith([obstacle(type, 3, 3)], {
        equipment: {
          weaponId: 'rpg7',
          armor: { head: null, torso: null, arms: null, legs: null },
        },
        weaponCharges: 1,
      });
    const overRock = applyAction({
      state: rocketState('rock'),
      action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
      config,
      items: allItems,
      mobs,
      rng: () => 0.5,
      lang: 'ru',
    });
    expect(overRock.ok).toBe(true);
    for (const type of ['wall', 'barricade'] as const) {
      const blocked = applyAction({
        state: rocketState(type),
        action: { type: 'shoot', targetId: 'mob_1', zone: 'torso' },
        config,
        items: allItems,
        mobs,
        rng: () => 0.5,
        lang: 'ru',
      });
      expect(blocked).toMatchObject({ ok: false, error: 'no_line_of_sight' });
    }
  });
});

describe('v1.70 holographic barrier deployable', () => {
  function stateWith(participants: Participant[], obstacles: Obstacle[] = []): BattleState {
    return {
      id: '11111111-1111-4111-8111-111111111111',
      round: 2,
      status: 'active',
      phase: 'player_turn',
      map: { width: 12, height: 10, obstacles },
      participants,
      turnOrder: participants.map((p) => p.id),
      currentActorId: 'player',
      log: [],
      context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
      healLimit: { current: 50, max: 97, regenPerRound: 13 },
      createdAt: NOW,
      updatedAt: NOW,
    };
  }
  const player = (): Participant => ({
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 5, intel: 0 },
    hp: 200,
    hpMax: 200,
    zoneHp: initialZoneHp(200),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'rusty_pipe',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    characterName: 'Test',
  });
  const mob = (over: Partial<Participant> = {}): Participant => {
    const def = mobs.find((entry) => entry.id === 'bandit_scout')!;
    return {
      id: 'mob_1',
      kind: 'mob',
      refId: def.id,
      stats: { ...def.stats },
      hp: 100,
      hpMax: 100,
      zoneHp: initialZoneHp(100),
      ap: 20,
      apMax: 20,
      hex: { q: 8, r: 3 },
      position: 'stand',
      facing: 0,
      equipment: { weaponId: 'psm_pistol', armor: { head: null, torso: null, arms: null, legs: null } },
      effects: [],
      mobLevel: def.level,
      mobNameKey: def.nameKey,
      ...over,
    };
  };

  it('ships a 20-tag craftable player-only barrier with art and recipe', () => {
    const item = throwableOf('hologram_barrier');
    expect(item.type).toBe('throwable');
    expect(item.price).toBe(20);
    expect(item.tags).toContain('player_only');
    expect(item.barrier).toEqual({ type: 'holo_barrier', ttlRounds: 3 });
    const recipe = gameData.recipes.recipes.find(
      (entry) => entry.id === 'craft_hologram_barrier',
    )!;
    const inputValue = recipe.inputs.reduce(
      (sum, input) => sum + itemOf(input.itemId).price * input.qty,
      0,
    );
    expect(inputValue).toBe(20);
    expect(
      gameData.training?.offers.some((offer) => offer.recipeId === recipe.id),
    ).toBe(true);
    for (const [file, size] of [
      ['client/assets/icons/equipment/hologram_barrier.png', 96],
      ['client/assets/obstacles/holo_barrier.png', 48],
      ['client/assets/icons/plates/asbestos.png', 96],
      ['client/assets/icons/plates/titanium.png', 96],
      ['client/assets/icons/plates/lead.png', 96],
    ] as const) {
      const buf = fs.readFileSync(path.join(ROOT, file));
      expect(buf.readUInt32BE(16), file).toBe(size);
      expect(buf.readUInt32BE(20), file).toBe(size);
    }
  });

  it('places a temporary holo barrier on an empty hex and blocks paths', () => {
    const inventory = [{ id: 1, itemId: 'hologram_barrier', qty: 1 }] as never;
    const state = stateWith([player(), mob()]);
    const result = applyAction({
      state,
      action: { type: 'throw', itemId: 'hologram_barrier', inventoryId: 1, to: { q: 3, r: 3 } },
      config,
      items: allItems,
      mobs,
      inventory,
      rng: () => 0,
      lang: 'ru',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const p = result.newState.participants.find((entry) => entry.id === 'player')!;
    expect(p.ap).toBe(21 - 8);
    const obstacle = result.newState.map.obstacles.find(
      (entry) => entry.hex.q === 3 && entry.hex.r === 3,
    )!;
    expect(obstacle).toMatchObject({
      type: 'holo_barrier',
      blocksLos: true,
      blocksMove: true,
      blocksMelee: true,
      blocksProjectile: true,
      ttlRounds: 3,
      image: '/assets/obstacles/holo_barrier.png',
    });
    expect(result.logEntries.some((entry) => entry.meta?.barrier === true)).toBe(true);
    expect(
      hasProjectilePath({
        from: { q: 1, r: 3 },
        to: { q: 8, r: 3 },
        obstacles: result.newState.map.obstacles,
        mapWidth: 12,
        mapHeight: 10,
      }),
    ).toBe(false);

    const occupied = applyAction({
      state: stateWith([player(), mob({ hex: { q: 3, r: 3 } })]),
      action: { type: 'throw', itemId: 'hologram_barrier', inventoryId: 1, to: { q: 3, r: 3 } },
      config,
      items: allItems,
      mobs,
      inventory,
      rng: () => 0,
      lang: 'ru',
    });
    expect(occupied).toMatchObject({ ok: false, error: 'occupied' });

    // Barriers expire with the other dynamic obstacles at the end of an enemy turn.
    const enemyTurn = runEnemyTurn({
      state: {
        ...result.newState,
        phase: 'enemy_turn',
        participants: result.newState.participants.map((entry) =>
          entry.id === 'mob_1' ? { ...entry, ap: 0 } : entry,
        ),
      },
      config,
      items: allItems,
      mobs,
      rng: () => 0.99,
      lang: 'ru',
    });
    const after = enemyTurn.newState.map.obstacles.find(
      (entry) => entry.type === 'holo_barrier',
    );
    expect(after?.ttlRounds).toBe(2);
  });

  it('is never chosen or resolved by NPC munitions', () => {
    const hostile = mob({
      hex: { q: 4, r: 3 },
      munitions: { throwables: { hologram_barrier: 2 }, rockets: 0, infinite: false },
    });
    const state = stateWith([player(), hostile]);
    const decision = decideMobAction({
      mob: hostile,
      state: { ...state, round: 2, phase: 'enemy_turn', currentActorId: 'mob_1' },
      items: allItems,
      mobs,
      config,
      rng: () => 0,
    });
    expect(decision.type).not.toBe('explosive');
  });
});

describe('v1.70 torso armor plates', () => {
  function makeDb() {
    const db = openDb(':memory:');
    createCharacter(db, {
      name: 'Броня',
      startLocationId: 'zarya',
      items: gameData.items.items,
      newGame: true,
    });
    updateCharacter(db, { id: 1, money: 100000 });
    addItem(db, 'scrap_metal', 100);
    addItem(db, 'polymer', 100);
    // v1.86: graded service materials (armor plates included).
    addItem(db, 'steel_ingot', 100);
    addItem(db, 'heavy_alloy', 100);
    addItem(db, 'thread', 100);
    addItem(db, 'leather_medium', 100);
    addItem(db, 'leather_heavy', 100);
    return db;
  }

  it('encodes plate material and zone and sums bonuses per zone', () => {
    const plates = armorPlatesFromCondition({
      accuracy: 1 + 0 * 4 + 0, // asbestos head
      magazine: 1 + 1 * 4 + 1, // titanium arms
      range: 1 + 2 * 4 + 2, // lead torso
    });
    expect(plates.map((entry) => entry && [entry.material, entry.zone])).toEqual([
      ['asbestos', 'head'],
      ['titanium', 'arms'],
      ['lead', 'torso'],
    ]);
    const bonuses = armorPlateBonuses(plates);
    expect(bonuses.physical.head).toBe(8);
    expect(bonuses.energy.arms).toBe(8);
    expect(bonuses.radiation.torso).toBe(10);
    expect(bonuses.poisonResist).toBe(1);
    // Invalid codes are ignored instead of producing phantom plates.
    expect(armorPlatesFromCondition({ accuracy: 999, magazine: -1, range: 0 })).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('upgrades a torso vest through the API and applies it to effective armor', async () => {
    const vest = addItem(app.db, 'drifter_vest', 1, null, [], true);
    equipItem(app.db, getCharacter(app.db)!, vest.id, gameData);
    let entry = await inventoryEntry(vest.id);
    expect(entry.armorPlates).toHaveLength(3);
    expect(entry.armorPlates.every((plate) => plate.material === null)).toBe(true);
    expect(entry.armorPlateCosts).toHaveLength(3);

    const baseEffective = effectiveItemForDisplay(
      armorOf('drifter_vest'),
      condition(),
      'common',
      config.itemCondition,
    ) as ArmorItem;

    const setPlate = async (slot: number, material: string, zone: string) =>
      post('/api/inventory/armor-plates', {
        inventoryId: vest.id,
        slot,
        material,
        zone,
      });

    expect((await setPlate(0, 'asbestos', 'head')).status).toBe(200);
    expect((await setPlate(1, 'titanium', 'arms')).status).toBe(200);
    expect((await setPlate(2, 'lead', 'torso')).status).toBe(200);

    entry = await inventoryEntry(vest.id);
    expect(entry.armorPlates.map((plate) => [plate.material, plate.zone])).toEqual([
      ['asbestos', 'head'],
      ['titanium', 'arms'],
      ['lead', 'torso'],
    ]);
    expect(entry.item.armor.head).toBe(baseEffective.armor.head + 8);
    expect(entry.item.armor.torso).toBe(baseEffective.armor.torso);
    expect(entry.item.energyArmor.arms).toBe((baseEffective.energyArmor?.arms ?? 0) + 8);
    expect(entry.item.radiationProtection).toBe(
      (baseEffective.radiationProtection ?? 0) + 10,
    );
    const row = getInventory(app.db).find((r) => r.id === vest.id)!;
    expect(row.upgradeAccuracy).toBeGreaterThan(0);
    expect(row.upgradeMagazine).toBeGreaterThan(0);
    expect(row.upgradeRange).toBeGreaterThan(0);

    // A non-torso armor piece is not upgradable with plates.
    const helmet = addItem(app.db, 'welder_mask', 1, null, [], true);
    const badArmor = await post('/api/inventory/armor-plates', {
      inventoryId: helmet.id,
      slot: 0,
      material: 'asbestos',
      zone: 'head',
    });
    expect(badArmor.status).toBe(400);
    expect(((await badArmor.json()) as { error: string }).error).toBe('not_upgradable');

    const bad = await post('/api/inventory/armor-plates', {
      inventoryId: vest.id,
      slot: 0,
      material: 'wood',
      zone: 'head',
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe('invalid_plate');

    // Removing a plate is free and clears the slot.
    const moneyBefore = (
      (await (await fetch(`${baseUrl}/api/inventory`)).json()) as ApiInventoryResponse
    ).character.money;
    const cleared = await post('/api/inventory/armor-plates', {
      inventoryId: vest.id,
      slot: 0,
      material: null,
      zone: null,
    });
    expect(cleared.status).toBe(200);
    const clearedBody = await cleared.json();
    expect(clearedBody.price).toBe(0);
    expect(clearedBody.character.money).toBe(moneyBefore);
    const clearedEntry = await inventoryEntry(vest.id);
    expect(clearedEntry.armorPlates[0].material).toBeNull();
  });

  it('feeds plate bonuses into the battle participant and radiation/poison defense', () => {
    const db = makeDb();
    const vest = addItem(db, 'drifter_vest', 1, null, [], true);
    equipItem(db, getCharacter(db)!, vest.id, gameData);
    // Encode asbestos head, titanium arms, lead torso directly through the
    // same columns the API writes.
    db.prepare(
      'UPDATE inventory SET upgrade_accuracy = ?, upgrade_magazine = ?, upgrade_range = ? WHERE id = ?',
    ).run(1, 6, 11, vest.id);
    const character = getCharacter(db)!;
    const participant = buildPlayerParticipant(
      db,
      character,
      gameData.items.items,
      {
        id: 'player',
        side: 'player',
        hex: { q: 1, r: 3 },
        config,
      },
      gameData.armorSets,
    );
    // Base drifter vest has head 0 / arms 4 / torso 14; asbestos adds +8
    // head, titanium +8 energy arms, lead adds +10% radiation on torso and
    // +1 poison resistance.
    expect(participant.equipment.armorValue?.head).toBe(8);
    expect(participant.equipment.energyArmorValue?.arms).toBe(4 + 8);
    expect(participant.radiationResistByZone?.torso).toBeGreaterThan(0);
    expect(
      (participant.radiationResistByZone?.torso ?? 0) -
        (participant.radiationResistByZone?.head ?? 0),
    ).toBe(10);
    expect(participant.setPoisonResist ?? 0).toBeGreaterThanOrEqual(1);
    const rad = getRadiationProtection(db, gameData.items.items, []);
    expect(rad).toBeGreaterThanOrEqual(10);
    db.close();
  });
});
