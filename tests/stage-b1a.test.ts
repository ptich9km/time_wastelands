// v0.2-B1a: perk framework — data/schema, availability, taking, bonuses and
// their application in battle, shop and XP formulas.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, recalcDerivedStats } from '../server/game/entities/character';
import { updateCharacter, getCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { getShop, restockIfNeeded } from '../server/db/shop-repo';
import {
  getCharacterPerks,
  getAvailablePerks,
  getPerkBonuses,
  takePerk,
} from '../server/game/entities/perk';
import { buildBattleState } from '../server/game/battle/start';
import { hitChance, rollCrit } from '../server/game/battle/formulas';
import { sellItem } from '../server/game/economy/shop';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { PerksFileSchema, type Perk } from '../server/schemas/perks';
import { perkRoutes } from '../server/api/perks';
import { characterRoutes } from '../server/api/character';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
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

// Level 2 with canonical derived stats for end = 4 (hp 70, ap 23) and one point.
function levelTwo(db: Database.Database) {
  const current = getCharacter(db)!;
  const base = recalcDerivedStats(
    { ...current, level: 2, agi: 4, end: 4, intel: 1, perk_points: 1 },
    { maxHpFlat: 0, apFlat: 0 },
  );
  return updateCharacter(db, {
    id: 1,
    level: 2,
    agi: 4,
    end: 4,
    intel: 1,
    perk_points: 1,
    hp_max: base.hp_max,
    ap_max: base.ap_max,
    hp_current: base.hp_current,
  });
}

function perkFile(perks: unknown[]) {
  return { version: '1.0', perks };
}

const basePerk = {
  nameKey: 'perk.test.name',
  descriptionKey: 'perk.test.desc',
  branch: 'combat',
  tier: 1,
  requirements: { level: 1, previousPerks: [] },
  effects: [{ type: 'hit_bonus_flat', value: 5 }],
};

describe('data/perks.json + PerksFileSchema', () => {
  it('загружает все перки, i18n-ключи есть в обоих языках', () => {
    expect(PERKS.length).toBeGreaterThanOrEqual(20);
    for (const perk of PERKS) {
      expect(gameData.i18n.ru[perk.nameKey]).toBeTruthy();
      expect(gameData.i18n.en[perk.nameKey]).toBeTruthy();
      expect(gameData.i18n.ru[perk.descriptionKey]).toBeTruthy();
      expect(gameData.i18n.en[perk.descriptionKey]).toBeTruthy();
    }
  });

  it('rank chains are explicit and contiguous', () => {
    const swift = PERKS.filter((perk) => perk.chainId === 'swift_learner');
    expect(swift.map((perk) => perk.rank)).toEqual([1, 2, 3]);
    expect(swift[0].id).toBe('swift_learner');
    expect(swift[2].requirements.previousPerks).toEqual(['swift_learner_2']);
  });

  it('previousPerks на несуществующий перк → ошибка', () => {
    const bad = perkFile([
      {
        ...basePerk,
        id: 'a',
        tier: 2,
        requirements: { level: 1, previousPerks: ['ghost'] },
      },
    ]);
    expect(() => PerksFileSchema.parse(bad)).toThrow();
  });

  it('цикл A→B→A → ошибка', () => {
    const bad = perkFile([
      { ...basePerk, id: 'a', tier: 1, requirements: { level: 1, previousPerks: ['b'] } },
      { ...basePerk, id: 'b', tier: 2, requirements: { level: 1, previousPerks: ['a'] } },
    ]);
    expect(() => PerksFileSchema.parse(bad)).toThrow();
  });

  it('tier предыдущего перка должен быть меньше текущего', () => {
    const bad = perkFile([
      { ...basePerk, id: 'a', tier: 2 },
      { ...basePerk, id: 'b', tier: 2, requirements: { level: 1, previousPerks: ['a'] } },
    ]);
    expect(() => PerksFileSchema.parse(bad)).toThrow();
  });
});

describe('perks: getCharacterPerks / getAvailablePerks', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('у нового персонажа перков нет', () => {
    expect(getCharacterPerks(db)).toEqual([]);
  });

  it('level 2, 1 очко: tier-1 доступны, sharp_eye — level, iron_grip — previous', () => {
    const character = levelTwo(db);
    const available = getAvailablePerks(db, character, PERKS);
    const byId = new Map(available.map((a) => [a.perk.id, a]));

    expect(byId.get('tough_skin')!.canTake).toBe(true);
    expect(byId.get('quick_hands')!.canTake).toBe(true);
    expect(byId.get('silver_tongue')!.canTake).toBe(true);
    expect(byId.get('sharp_eye')!.canTake).toBe(false);
    expect(byId.get('sharp_eye')!.reason).toBe('level');
    expect(byId.get('iron_grip')!.reason).toBe('previous');
    expect(byId.get('lucky_star')!.reason).toBe('previous');
  });

  it('нет очков → reason no_points, взятый перк → reason taken', () => {
    const character = updateCharacter(db, { id: 1, level: 2, agi: 4, end: 4, perk_points: 0 });
    const before = new Map(getAvailablePerks(db, character, PERKS).map((a) => [a.perk.id, a]));
    expect(before.get('tough_skin')!.reason).toBe('no_points');

    db.prepare("INSERT INTO character_perks (character_id, perk_id) VALUES (1, 'tough_skin')").run();
    const after = new Map(getAvailablePerks(db, character, PERKS).map((a) => [a.perk.id, a]));
    expect(after.get('tough_skin')!.isTaken).toBe(true);
    expect(after.get('tough_skin')!.canTake).toBe(false);
    expect(after.get('tough_skin')!.reason).toBe('taken');
  });
});

describe('perks: takePerk', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('успех: строка в character_perks +1, perk_points −1', () => {
    const character = levelTwo(db);
    const result = takePerk(db, character, 'tough_skin', PERKS);
    expect(result).toEqual({ ok: true });
    expect(getCharacterPerks(db)).toEqual(['tough_skin']);
    expect(getCharacter(db)!.perk_points).toBe(0);
  });

  it('повторный перк → taken', () => {
    const character = levelTwo(db);
    expect(takePerk(db, character, 'tough_skin', PERKS).ok).toBe(true);
    expect(takePerk(db, getCharacter(db)!, 'tough_skin', PERKS))
      .toEqual({ ok: false, error: 'taken' });
  });

  it('нет очков → no_points', () => {
    const character = levelTwo(db);
    updateCharacter(db, { id: 1, perk_points: 0 });
    expect(takePerk(db, character, 'tough_skin', PERKS))
      .toEqual({ ok: false, error: 'no_points' });
  });

  it('не выполнены требования → requirements', () => {
    const character = updateCharacter(db, { id: 1, level: 2, str: 3, perk_points: 1 });
    expect(takePerk(db, character, 'iron_grip', PERKS))
      .toEqual({ ok: false, error: 'requirements' });
  });

  it('несуществующий перк → not_found', () => {
    const character = levelTwo(db);
    expect(takePerk(db, character, 'no_such_perk', PERKS))
      .toEqual({ ok: false, error: 'not_found' });
  });
});

describe('perks: getPerkBonuses', () => {
  it('tough_skin → maxHpFlat 10', () => {
    expect(getPerkBonuses(['tough_skin'], PERKS).maxHpFlat).toBe(10);
  });

  it('iron_grip + sharp_eye → damageMult 1.1, hitBonusFlat 5', () => {
    const bonuses = getPerkBonuses(['iron_grip', 'sharp_eye'], PERKS);
    expect(bonuses.damageMult).toBeCloseTo(1.1, 10);
    expect(bonuses.hitBonusFlat).toBe(5);
  });

  it('swift_learner ranks take the highest value, not the product', () => {
    // Ranks replace each other in Reborn: I+II = +10%, III = +25%.
    const two = getPerkBonuses(['swift_learner', 'swift_learner_2'], PERKS);
    expect(two.skillGrowthMult).toBeCloseTo(1.1, 10);
    const three = getPerkBonuses(
      ['swift_learner', 'swift_learner_2', 'swift_learner_3'],
      PERKS,
    );
    expect(three.skillGrowthMult).toBeCloseTo(1.25, 10);
    expect(getPerkBonuses([], PERKS).skillGrowthMult).toBe(1);
  });

  it('rank chains add up to the listed total (Billy Kid III = +3–6)', () => {
    const bonuses = getPerkBonuses(
      ['billy_kid_1', 'billy_kid_2', 'billy_kid_3'],
      PERKS,
    );
    expect(bonuses.weaponDamageMin.light).toBe(3);
    expect(bonuses.weaponDamageMax.light).toBe(6);
    expect(bonuses.weaponHit.light ?? 0).toBe(0);
  });

  it('Reborn-порт агрегирует урон/точность/дальность по категориям', () => {
    const bonuses = getPerkBonuses(
      ['billy_kid_2', 'aimed_shot_1', 'eagle_eye_1', 'rifleman'],
      PERKS,
    );
    // Rank II alone is the increment; the chain test below pins the total.
    expect(bonuses.weaponDamageMin.light).toBe(1);
    expect(bonuses.weaponDamageMax.light).toBe(2);
    expect(bonuses.weaponDamageMin.medium).toBe(2);
    expect(bonuses.weaponDamageMax.medium).toBe(5);
    expect(bonuses.weaponHit.light).toBe(5);
    expect(bonuses.weaponRange.light).toBe(1);
    // Defaults stay neutral.
    expect(bonuses.weaponHit.heavy ?? 0).toBe(0);
    expect(bonuses.monsterDamageMult).toBe(1);
  });

  it('Reborn-порт: золото/яд/пси/смерть', () => {
    const bonuses = getPerkBonuses(
      ['here_you_are', 'snake_eater', 'poison_addict', 'psi_attack', 'thrifty_person_2'],
      PERKS,
    );
    expect(bonuses.goldenChanceBonus).toBeCloseTo(0.1, 10);
    expect(bonuses.poisonResistMin).toBe(2);
    expect(bonuses.poisonResistMax).toBe(5);
    expect(bonuses.poisonImmune).toBe(true);
    expect(bonuses.psiDamageMult).toBeCloseTo(1.05, 10);
    expect(bonuses.deathKeepRatio).toBe(0.4);
  });

  it('несколько damage_mult перемножаются: 1.1 × 1.2 = 1.32', () => {
    const custom: Perk[] = [
      { ...PERKS[0], id: 'dmg_a', effects: [{ type: 'damage_mult', value: 1.1 }] },
      { ...PERKS[0], id: 'dmg_b', effects: [{ type: 'damage_mult', value: 1.2 }] },
    ];
    expect(getPerkBonuses(['dmg_a', 'dmg_b'], custom).damageMult).toBeCloseTo(1.32, 10);
  });
});

describe('perks applied: battle, formulas, shop', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('buildBattleState: tough_skin → hpMax из characters.hp_max, без повторного +10', () => {
    const character = levelTwo(db);
    expect(takePerk(db, character, 'tough_skin', PERKS).ok).toBe(true);
    const stored = getCharacter(db)!;
    expect(stored.hp_max).toBe(character.hp_max + 10);
    const state = buildBattleState(
      db,
      gameData.world,
      stored,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const player = state.participants.find((p) => p.kind === 'player')!;
    // Stored 75 must not become 85 in battle.
    expect(player.hpMax).toBe(stored.hp_max);
    expect(player.hp).toBe(stored.hp_current);
  });

  it('hitChance: hitBonusFlat +5 добавляет ровно 5 процентных пунктов', () => {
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
    const boosted = hitChance({ ...params, attackerBonuses: { hitBonusFlat: 5 } });
    expect(boosted.chance - base.chance).toBeCloseTo(5, 10);
  });

  it('rollCrit: critChanceFlat +5 повышает шанс на 5 пунктов', () => {
    const config = gameData.battleConfig.damage;
    // intel 0 → base 5%. rng 0.07 is above 5% and below 10%.
    expect(rollCrit({ intel: 0, config, rng: () => 0.07 })).toBe(false);
    expect(rollCrit({ intel: 0, config, rng: () => 0.07, critChanceFlat: 5 })).toBe(true);
  });

  it('sellItem: silver_tongue умножает цену продажи на 1.1', () => {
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

    const character = updateCharacter(db, { id: 1, level: 2, intel: 1, perk_points: 1 });
    expect(takePerk(db, character, 'silver_tongue', PERKS).ok).toBe(true);

    // The same stack keeps one pelt after the first sale.
    const second = sellItem(db, gameData, shop.id, rows[0].id);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.price).toBe(Math.max(1, Math.round(basePrice * 1.1)));
    }
  });
});

describe('perks REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    levelTwo(db);
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(perkRoutes);
    await app.register(characterRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/perks → все перки, takenIds и perkPoints', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/perks' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.available).toHaveLength(PERKS.length);
    expect(body.takenIds).toEqual([]);
    expect(body.perkPoints).toBe(1);
    const toughSkin = body.available.find((p: { perkId: string }) => p.perkId === 'tough_skin');
    expect(toughSkin.canTake).toBe(true);
    const swift = body.available.find(
      (p: { perkId: string }) => p.perkId === 'swift_learner_2',
    );
    expect(swift.chainId).toBe('swift_learner');
    expect(swift.rank).toBe(2);
  });

  it('Steel Skin armor appears in the character armor breakdown', async () => {
    const take = await app.inject({
      method: 'POST',
      url: '/api/perks/take',
      payload: { perkId: 'steel_skin_1' },
    });
    expect(take.statusCode).toBe(200);

    const res = await app.inject({ method: 'GET', url: '/api/character' });
    expect(res.statusCode).toBe(200);
    const character = res.json().character;
    expect(character.armorBreakdown.perkFlat).toBe(2);
    expect(character.armorBreakdown.totalFlat).toBe(2);
  });

  it('POST /api/perks/take → 200, повторный запрос → 400 taken', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/perks/take',
      payload: { perkId: 'tough_skin' },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().character.perk_points).toBe(0);
    expect(first.json().takenIds).toEqual(['tough_skin']);

    const second = await app.inject({
      method: 'POST',
      url: '/api/perks/take',
      payload: { perkId: 'tough_skin' },
    });
    expect(second.statusCode).toBe(400);
    expect(second.json().error).toBe('taken');
  });
});
