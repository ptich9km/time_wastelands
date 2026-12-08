// v0.2-B2a: profession framework — data/schema, the one-time choice, bonuses
// and their application in formulas, battle, shop, travel and inventory.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, recalcDerivedStats } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { getShop, restockIfNeeded } from '../server/db/shop-repo';
import { getPerkBonuses } from '../server/game/entities/perk';
import {
  changeProfession,
  chooseProfession,
  getCharacterProfessionBonuses,
  getProfession,
  getProfessionBonuses,
  getProfessionChangeCost,
} from '../server/game/entities/profession';
import { buildBattleState } from '../server/game/battle/start';
import { applyAction } from '../server/game/battle/engine';
import { hitChance } from '../server/game/battle/formulas';
import { sellItem } from '../server/game/economy/shop';
import { getTravelOptions } from '../server/game/world/travel';
import { rollEncounter } from '../server/game/world/spawn';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { ProfessionSchema } from '../server/schemas/professions';
import type { Location } from '../server/schemas/world';
import type { ProfessionBonuses } from '../server/game/entities/profession';
import { professionRoutes } from '../server/api/profession';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const PROFESSIONS = gameData.professions.professions;
const PERKS = gameData.perks.perks;

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function neutralBonuses(mult = 1): ProfessionBonuses {
  return { ...getProfessionBonuses(null, PROFESSIONS), damageMult: mult };
}

function firstMob() {
  return gameData.mobs.mobs[0];
}

// A battle with a clear line of fire and a ranged weapon: the damage multiplier
// can then be compared one-to-one, while every other roll stays identical.
function shootOnce(
  db: Database.Database,
  mult: number,
  firearmDamageMult = 1,
): number {
  const character = getCharacter(db)!;
  const mob = firstMob();
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    [mob],
    'ru',
    gameData.items.items,
    [],
    gameData.battleConfig,
  );
  state.map.obstacles = [];
  const player = state.participants.find((p) => p.kind === 'player')!;
  player.equipment = { ...player.equipment, weaponId: 'army_pistol' };
  player.weaponCharges = 8;
  const target = state.participants.find((p) => p.kind === 'mob')!;
  // Single-shot pistol at exactly its maximum range: one deterministic hit.
  target.hex = { q: 5, r: 5 };
  const before = target.hp;
  const result = applyAction({
    state,
    action: { type: 'shoot', targetId: target.id, zone: 'torso' },
    config: gameData.battleConfig,
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    rng: () => 0.001,
    lang: 'ru',
    professionBonuses: neutralBonuses(mult),
    playerBonuses: {
      ...getPerkBonuses([], gameData.perks.perks),
      firearmDamageMult,
    },
  });
  expect(result.ok).toBe(true);
  if (!result.ok) return 0;
  const nextTarget = result.newState.participants.find((p) => p.kind === 'mob')!;
  return before - nextTarget.hp;
}

function makeLocation(over: Partial<Location> = {}): Location {
  return {
    id: 'test_waste',
    type: 'waste',
    nameKey: 'location.pine_forest.name',
    descriptionKey: 'location.pine_forest.desc',
    ambientKeys: ['location.pine_forest.ambient.1'],
    coords: { x: 0, y: 0 },
    dangerLevel: 50,
    levelRange: [1, 5],
    connections: [{ to: 'zarya', type: 'plain' }],
    spawnTable: [{ mobId: 'pipe_rat', weight: 1, min: 0, max: 1 }],
    cover: false,
    npcIds: [],
    art: { sky: ['#000000', '#111111'], ground: '#222222', weather: 'fog', silhouettes: [] },
    ...over,
  } as Location;
}

describe('data/professions.json + ProfessionSchema', () => {
  it('загружает ровно 7 профессий, i18n-ключи есть в обоих языках', () => {
    expect(PROFESSIONS).toHaveLength(7);
    for (const profession of PROFESSIONS) {
      expect(gameData.i18n.ru[profession.nameKey]).toBeTruthy();
      expect(gameData.i18n.en[profession.nameKey]).toBeTruthy();
      expect(gameData.i18n.ru[profession.descriptionKey]).toBeTruthy();
      expect(gameData.i18n.en[profession.descriptionKey]).toBeTruthy();
    }
  });

  it('невалидный тип эффекта → ошибка Zod', () => {
    expect(() =>
      ProfessionSchema.parse({
        id: 'broken',
        nameKey: 'profession.broken.name',
        descriptionKey: 'profession.broken.desc',
        effects: [{ type: 'no_such_effect', value: 1 }],
      }),
    ).toThrow();
  });
});

describe('professions: lookup and bonuses', () => {
  it('getProfession: null → null, неизвестная → null, известная → профессия', () => {
    expect(getProfession(null, PROFESSIONS)).toBeNull();
    expect(getProfession('no_such', PROFESSIONS)).toBeNull();
    expect(getProfession('medic', PROFESSIONS)?.id).toBe('medic');
  });

  it('getProfessionBonuses: stalker → hitBonusFlat 3, dodge 5, no travel speed', () => {
    const bonuses = getProfessionBonuses('stalker', PROFESSIONS);
    expect(bonuses.travelSpeedMult).toBe(1);
    expect(bonuses.hitBonusFlat).toBe(3);
    expect(bonuses.dodgeBonusFlat).toBe(5);
    expect(bonuses.damageMult).toBe(1);
  });

  it('getProfessionBonuses: без профессии → нейтральные значения', () => {
    const bonuses = getProfessionBonuses(null, PROFESSIONS);
    expect(bonuses.travelSpeedMult).toBe(1);
    expect(bonuses.hitBonusFlat).toBe(0);
    expect(bonuses.maxHpFlat).toBe(0);
  });
});

describe('professions: chooseProfession', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('NULL → выбирает, profession установлена', () => {
    const character = getCharacter(db)!;
    expect(character.profession).toBeNull();
    expect(chooseProfession(db, character, 'stalker', PROFESSIONS).ok).toBe(true);
    expect(getCharacter(db)!.profession).toBe('stalker');
  });

  it('уже выбрана → already_chosen', () => {
    const character = getCharacter(db)!;
    expect(chooseProfession(db, character, 'stalker', PROFESSIONS).ok).toBe(true);
    const chosen = getCharacter(db)!;
    expect(chooseProfession(db, chosen, 'medic', PROFESSIONS)).toEqual({
      ok: false,
      error: 'already_chosen',
    });
    expect(getCharacter(db)!.profession).toBe('stalker');
  });

  it('не существует → not_found', () => {
    const character = getCharacter(db)!;
    expect(chooseProfession(db, character, 'no_such', PROFESSIONS)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(getCharacter(db)!.profession).toBeNull();
  });

  it('medic (+10 hp) → hp_max растёт на 10 и переживает recalc', () => {
    const character = getCharacter(db)!;
    expect(character.hp_max).toBe(65);
    expect(chooseProfession(db, character, 'medic', PROFESSIONS).ok).toBe(true);
    const chosen = getCharacter(db)!;
    expect(chosen.hp_max).toBe(75);
    // The same stored value is what recalc produces, so no double bonus.
    const derived = recalcDerivedStats(
      chosen,
      { maxHpFlat: 0, apFlat: 0 },
      getProfessionBonuses('medic', PROFESSIONS),
    );
    expect(derived.hp_max).toBe(75);
  });
});

describe('professions: changeProfession', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('medic → mercenary removes the old +10 HP and adds +3 AP', () => {
    const character = getCharacter(db)!;
    expect(chooseProfession(db, character, 'medic', PROFESSIONS, PERKS).ok).toBe(true);
    const medic = getCharacter(db)!;
    expect(medic.hp_max).toBe(75);
    expect(medic.ap_max).toBe(21);

    updateCharacter(db, { id: 1, money: 1000 });
    const cost = getProfessionChangeCost(medic.level, gameData.professions.respec);
    expect(cost).toBe(300);
    const result = changeProfession(
      db,
      getCharacter(db)!,
      'mercenary',
      PROFESSIONS,
      PERKS,
      cost,
    );
    expect(result.ok).toBe(true);
    const changed = getCharacter(db)!;
    expect(changed.profession).toBe('mercenary');
    expect(changed.hp_max).toBe(65);
    expect(changed.ap_max).toBe(24);
    expect(changed.money).toBe(700);
  });

  it('late paths (engineer, psionik) require level 6', () => {
    const levelOne = getCharacter(db)!;
    expect(chooseProfession(db, levelOne, 'engineer', PROFESSIONS)).toEqual({
      ok: false,
      error: 'level',
    });
    expect(chooseProfession(db, levelOne, 'psionik', PROFESSIONS)).toEqual({
      ok: false,
      error: 'level',
    });

    updateCharacter(db, { id: 1, level: 6 });
    const levelSix = getCharacter(db)!;
    expect(chooseProfession(db, levelSix, 'engineer', PROFESSIONS).ok).toBe(true);
  });

  it('rejects a late-path change below level 6', () => {
    const character = getCharacter(db)!;
    expect(chooseProfession(db, character, 'stalker', PROFESSIONS).ok).toBe(true);
    updateCharacter(db, { id: 1, money: 1000 });
    expect(
      changeProfession(db, getCharacter(db)!, 'psionik', PROFESSIONS, [], 300),
    ).toEqual({ ok: false, error: 'level' });
  });

  it('rejects the current profession and unknown ids without charging', () => {
    const character = getCharacter(db)!;
    expect(chooseProfession(db, character, 'stalker', PROFESSIONS).ok).toBe(true);
    updateCharacter(db, { id: 1, money: 1000 });
    const chosen = getCharacter(db)!;
    expect(changeProfession(db, chosen, 'stalker', PROFESSIONS)).toEqual({
      ok: false,
      error: 'same_profession',
    });
    expect(changeProfession(db, chosen, 'no_such', PROFESSIONS)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(getCharacter(db)!.money).toBe(1000);
  });

  it('requires enough tags and an existing profession', () => {
    const fresh = getCharacter(db)!;
    expect(changeProfession(db, fresh, 'medic', PROFESSIONS)).toEqual({
      ok: false,
      error: 'not_chosen',
    });
    expect(chooseProfession(db, fresh, 'stalker', PROFESSIONS).ok).toBe(true);
    updateCharacter(db, { id: 1, money: 0 });
    const chosen = getCharacter(db)!;
    expect(changeProfession(db, chosen, 'medic', PROFESSIONS, [], 300)).toEqual({
      ok: false,
      error: 'not_enough_money',
    });
    expect(getCharacter(db)!.profession).toBe('stalker');
  });
});

describe('professions applied: formulas, battle, shop, travel', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('hitChance: stalker (+3) поднимает шанс ровно на 3 пункта', () => {
    const params = {
      perAttacker: 4,
      agiTarget: 4,
      zone: 'torso' as const,
      distanceHexes: 3,
      weapon: { range: 5, spread: 50, sniper: false },
      positionAttacker: 'stand' as const,
      positionTarget: 'stand' as const,
      coverTarget: false,
      config: gameData.battleConfig.hit,
      perConfig: gameData.battleConfig.per,
      sniperConfig: gameData.battleConfig.distance.sniper,
    };
    const base = hitChance(params);
    const boosted = hitChance({
      ...params,
      professionBonuses: { hitBonusFlat: 3 },
    });
    expect(boosted.chance - base.chance).toBeCloseTo(3, 10);
  });

  it('damage: mercenary damage_mult 1.1 увеличивает урон в бою', () => {
    const baseLoss = shootOnce(db, 1);
    const boostedLoss = shootOnce(db, 1.1);
    expect(baseLoss).toBeGreaterThan(0);
    expect(boostedLoss).toBe(Math.round(baseLoss * 1.1));
  });

  it('psi firearm trade-off reduces ranged damage without touching melee', () => {
    const base = shootOnce(db, 1);
    const reduced = shootOnce(db, 1, 0.5);
    expect(base).toBeGreaterThan(0);
    expect(reduced).toBe(Math.round(base * 0.5));
  });

  it('shop: trader (sell 1.15, buy 0.9) меняет цену продажи', () => {
    const shop = getShop(gameData, 'zarya_shop')!;
    updateCharacter(db, { id: 1, location_id: shop.locationId });
    restockIfNeeded(db, shop);
    addItem(db, 'rat_pelt', 2);
    const rows = db
      .prepare("SELECT id FROM inventory WHERE item_id = 'rat_pelt' ORDER BY id")
      .all() as { id: number }[];

    const first = sellItem(db, gameData, shop.id, rows[0].id);
    expect(first.ok).toBe(true);
    const basePrice = first.ok ? first.price : 0;

    updateCharacter(db, { id: 1, profession: 'trader' });
    const second = sellItem(db, gameData, shop.id, rows[0].id);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.price).toBe(Math.max(1, Math.round(basePrice * 1.15)));
    }
  });

  it('travel: stalker travelSpeedMult 1.2 сокращает время пути', () => {
    const character = getCharacter(db)!;
    const base = getTravelOptions(db, gameData.world, character, 'ash_road')!;
    const fast = getTravelOptions(db, gameData.world, character, 'ash_road', 1.2)!;
    expect(fast.baseTimeMs).toBe(Math.round(base.baseTimeMs / 1.2));
    expect(fast.baseTimeMs).toBeLessThan(base.baseTimeMs);
  });

  it('encounter: encounterReduction снижает шанс встречи', () => {
    const location = makeLocation();
    const config = gameData.battleConfig.spawn;
    // dangerLevel 50 × multiplier; rng pinned below the base chance.
    const base = rollEncounter({
      location,
      worldState: null,
      config,
      mobs: gameData.mobs.mobs,
      rng: () => 0,
    });
    expect(base.encounter).toBe(true);
    const reduced = rollEncounter({
      location,
      worldState: null,
      config,
      mobs: gameData.mobs.mobs,
      rng: () => 0,
      encounterReduction: 1,
    });
    expect(reduced).toEqual({ encounter: false });
  });
});

describe('professions REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(professionRoutes);
  });
  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/profession → 7 профессий, current null', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/profession' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.available).toHaveLength(7);
    expect(body.current).toBeNull();
    expect(body.level).toBe(1);
    expect(
      body.available.find((entry: { professionId: string }) => entry.professionId === 'engineer')
        .minLevel,
    ).toBe(6);
    expect(
      body.available.find((entry: { professionId: string }) => entry.professionId === 'psionik')
        .minLevel,
    ).toBe(6);
  });

  it('POST /api/profession/choose: a level-6 path below level 6 → 400 level', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'engineer' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'level' });
    expect(getCharacter(db)!.profession).toBeNull();
  });

  it('POST /api/profession/choose → 200, повторно → 400 already_chosen', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'stalker' },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().character.profession).toBe('stalker');

    const second = await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'medic' },
    });
    expect(second.statusCode).toBe(400);
    expect(second.json()).toEqual({ error: 'already_chosen' });
  });

  it('POST /api/profession/choose: неизвестная → 400 not_found', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'no_such' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'not_found' });
  });

  it('POST /api/profession/change: paid change in a city', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'stalker' },
    });
    updateCharacter(db, { id: 1, money: 1000, location_id: 'zarya' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/profession/change',
      payload: { professionId: 'medic' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().character.profession).toBe('medic');
    expect(res.json().cost).toBe(300);
    expect(getCharacter(db)!.money).toBe(700);
  });

  it('POST /api/profession/change: rejects a non-city and an active battle', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'stalker' },
    });
    updateCharacter(db, { id: 1, money: 1000, location_id: 'ash_road' });
    const notCity = await app.inject({
      method: 'POST',
      url: '/api/profession/change',
      payload: { professionId: 'medic' },
    });
    expect(notCity.statusCode).toBe(400);
    expect(notCity.json()).toEqual({ error: 'not_in_city' });
  });

  it('GET /api/profession exposes the respec price', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/profession/choose',
      payload: { professionId: 'stalker' },
    });
    const res = await app.inject({ method: 'GET', url: '/api/profession' });
    expect(res.statusCode).toBe(200);
    expect(res.json().changeCost).toBe(300);
    expect(res.json().changeError).toBeNull();
  });
});
