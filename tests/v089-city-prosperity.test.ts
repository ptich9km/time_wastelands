// v0.89: city prosperity tied to the strategic emulation, home city choice,
// contribution from sales/quests/contracts/crime, negative actions (patrols,
// mine capture, buying out supplies), prosperity-gated shop stock and the
// daily mayor report.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { getShop, getShopState, setShopStock } from '../server/db/shop-repo';
import { getLocationStrategy, saveFactionStrategy, saveLocationStrategy } from '../server/db/strategy-repo';
import { getBattle } from '../server/db/battle-repo';
import { sellItem, buyItem, prepareShopStock } from '../server/game/economy/shop';
import {
  CITY_PROSPERITY_GOODS,
  CITY_PERIOD_MS,
  applyCityProsperityStock,
  cityBaseline,
  ensureCityState,
  getCityProsperityView,
  getHomeCityId,
  recordCityHostileAction,
  recordCityResourceLoss,
  recordCityShopDepletion,
  recordCityCrimeDefense,
  setHomeCity,
  takeCityDailyReport,
} from '../server/game/world/city-prosperity';
import { ensureStrategySeeded } from '../server/game/world/strategy';
import { cityRoutes } from '../server/api/city';
import { shopRoutes } from '../server/api/shop';
import { syncAfterBattle } from '../server/game/battle/sync';
import { startQuest, onTalk, claimQuest } from '../server/game/entities/quest';
import { acceptContract, claimContract } from '../server/game/economy/contracts';
import { setContractProgress } from '../server/db/contract-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
let app: FastifyInstance;

function location(id: string) {
  return gameData.world.locations.find((entry) => entry.id === id)!;
}

function seedCharacter(newGame = false) {
  createCharacter(db, {
    name: 'Горожанин',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame,
  });
  updateCharacter(db, { id: 1, money: 1000 });
  ensureStrategySeeded(db, gameData);
}

beforeEach(async () => {
  db = openDb(':memory:');
  seedCharacter();
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(cityRoutes);
  await app.register(shopRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.89 home city and contribution', () => {
  it('settles in a city through the API and validates the location', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/city/home',
      payload: { locationId: 'zarya' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().homeCity).toBe('zarya');
    expect(res.json().city.homeCity).toBe(true);
    expect(getHomeCityId(db)).toBe('zarya');

    const notCity = await app.inject({
      method: 'POST',
      url: '/api/city/home',
      payload: { locationId: 'ash_road' },
    });
    expect(notCity.statusCode).toBe(400);
    expect(notCity.json().error).toBe('not_city');

    updateCharacter(db, { id: 1, location_id: 'pepel' });
    const away = await app.inject({
      method: 'POST',
      url: '/api/city/home',
      payload: { locationId: 'zarya' },
    });
    expect(away.statusCode).toBe(400);
    expect(away.json().error).toBe('not_in_location');
  });

  it('counts resource sales, gives the home bonus and records history', () => {
    setHomeCity(db, gameData, 'zarya', 1);
    const city = location('zarya');
    const now = Date.now();
    const before = ensureCityState(db, gameData, 'zarya', now)!;
    const row = addItem(db, 'rat_pelt', 1);
    const shop = getShop(gameData, 'zarya_shop')!;
    prepareShopStock(db, gameData, shop, now);
    const sold = sellItem(db, gameData, shop.id, row.id);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    // 15 × 50% = 7, home city resource bonus +10% => 8, still <= buy price.
    expect(sold.price).toBe(8);
    expect(sold.city?.home).toBe(true);
    expect(sold.city?.points).toBeGreaterThan(0);
    const after = ensureCityState(db, gameData, 'zarya', Date.now())!;
    expect(after.prosperity).toBeGreaterThan(before.prosperity);
    const view = getCityProsperityView(db, gameData, city, Date.now())!;
    expect(view.contribution.points).toBeGreaterThan(0);
    expect(view.contribution.soldValue).toBe(8);
    expect(view.history).toHaveLength(7);
    expect(view.history[view.history.length - 1]!.points).toBeGreaterThan(0);
    expect(view.history[view.history.length - 1]!.current).toBe(true);
    expect(view.unlocked.map((entry) => entry.itemId)).toEqual(
      expect.arrayContaining(['resin', 'coal']),
    );
  });

  it('uses the existing strategic emulation as the prosperity baseline', () => {
    saveFactionStrategy(db, {
      factionId: 'soviet',
      supplies: 30,
      scrap: 0,
      polymer: 0,
      military: 10,
      morale: 20,
      updatedAt: new Date().toISOString(),
    });
    saveLocationStrategy(db, {
      ...getLocationStrategy(db, 'soviet_base')!,
      controllerId: 'soviet',
      unrest: 40,
    });
    const low = cityBaseline(db, gameData, location('soviet_base'));
    saveFactionStrategy(db, {
      factionId: 'soviet',
      supplies: 240,
      scrap: 50,
      polymer: 50,
      military: 40,
      morale: 90,
      updatedAt: new Date().toISOString(),
    });
    saveLocationStrategy(db, {
      ...getLocationStrategy(db, 'soviet_base')!,
      controllerId: 'soviet',
      unrest: 0,
    });
    const high = cityBaseline(db, gameData, location('soviet_base'));
    expect(high.prosperity).toBeGreaterThan(low.prosperity);
    expect(high.crimeTarget).toBeLessThan(low.crimeTarget);
  });

  it('quests and contracts in the city add contribution and prosperity', async () => {
    setHomeCity(db, gameData, 'zarya', 1);
    const before = ensureCityState(db, gameData, 'zarya', 1_000_000)!;

    const quests = gameData.quests.quests;
    const character = getCharacter(db)!;
    expect(startQuest(db, character, 'wake_up', quests).ok).toBe(true);
    onTalk(db, 'koval', quests);
    const claimed = claimQuest(db, getCharacter(db)!, 'wake_up', quests, {
      items: gameData.items.items,
      world: gameData.world,
      npcs: gameData.npcs.npcs,
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.city?.cityId).toBe('zarya');
    expect(claimed.city?.points).toBeGreaterThan(0);

    const contract = gameData.contracts!.contracts.find((entry) => entry.id === 'zarya_rats')!;
    const accepted = acceptContract(
      db,
      getCharacter(db)!,
      contract,
      gameData.items.items,
      Date.now(),
      { professionRanks: gameData.professionRanks.ranks },
    );
    expect(accepted.ok).toBe(true);
    setContractProgress(db, contract.id, contract.qty);
    const contractClaim = claimContract(db, contract, {
      items: gameData.items.items,
      world: gameData.world,
      professionRanks: gameData.professionRanks.ranks,
    });
    expect(contractClaim.ok).toBe(true);
    if (!contractClaim.ok) return;
    expect(contractClaim.city?.cityId).toBe('zarya');
    expect(contractClaim.city?.points).toBeGreaterThan(0);

    const after = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    expect(after.prosperity).toBeGreaterThan(before.prosperity);
    const view = getCityProsperityView(db, gameData, location('zarya'), 1_000_000)!;
    expect(view.contribution.points).toBeGreaterThanOrEqual(20);
  });
});

describe('v0.89 crime, patrols and negative actions', () => {
  it('starts a city patrol battle and winning it lowers crime and raises contribution', async () => {
    setHomeCity(db, gameData, 'zarya', 1);
    const before = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    const started = await app.inject({
      method: 'POST',
      url: '/api/city/zarya/patrol',
      payload: { lang: 'ru' },
    });
    expect(started.statusCode).toBe(201);
    const battleId = started.json().battleId as string;
    const battle = getBattle(db, battleId)!;
    expect(battle.context.crimeCityId).toBe('zarya');
    const state = { ...battle, status: 'victory' as const };
    state.participants = state.participants.map((participant) =>
      participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
    );
    const sync = syncAfterBattle({
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.9,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
      missions: gameData.missions?.missions ?? [],
      militaryRanks: gameData.militaryRanks?.ranks ?? [],
      contracts: gameData.contracts?.contracts ?? [],
      armorSets: gameData.armorSets?.sets ?? [],
    });
    expect(sync).toBeTruthy();
    const after = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    expect(after.crime).toBeLessThan(before.crime);
    expect(after.prosperity).toBeGreaterThan(before.prosperity);
    const view = getCityProsperityView(db, gameData, location('zarya'), 1_000_000)!;
    expect(view.contribution.crimeWins).toBe(1);
    // Existing strategic unrest also drops.
    expect(getLocationStrategy(db, 'zarya')!.unrest).toBe(0);
  });

  it('killing city patrols and capturing a mine hurt the controller cities', () => {
    saveLocationStrategy(db, {
      ...getLocationStrategy(db, 'pepel')!,
      controllerId: 'usa',
    });
    const before = ensureCityState(db, gameData, 'pepel', 1_000_000)!;
    const hostile = recordCityHostileAction(db, gameData, 'usa', 4, 2, 1_000_000);
    expect(hostile.map((entry) => entry.cityId)).toContain('pepel');
    let after = ensureCityState(db, gameData, 'pepel', 1_000_000)!;
    expect(after.prosperity).toBeLessThan(before.prosperity);
    expect(after.crime).toBeGreaterThan(before.crime);

    const beforeMine = after;
    const mineLoss = recordCityResourceLoss(db, gameData, 'coal_pit', 'usa', 1_000_000);
    expect(mineLoss.map((entry) => entry.cityId)).toContain('pepel');
    after = ensureCityState(db, gameData, 'pepel', 1_000_000)!;
    expect(after.prosperity).toBeLessThan(beforeMine.prosperity);
  });

  it('buying out the city supplies drops prosperity and crime rises once per day', () => {
    const shop = getShop(gameData, 'zarya_shop')!;
    prepareShopStock(db, gameData, shop, 1_000_000);
    const before = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    const now = 1_000_000;
    for (const row of getShopState(db, shop.id)) {
      const item = gameData.items.items.find((entry) => entry.id === row.itemId);
      if (!item) continue;
      if (item.type === 'weapon' || item.type === 'armor' || item.type === 'backpack') continue;
      setShopStock(db, shop.id, row.itemId, row.playerStock, row.playerStock);
    }
    const depleted = recordCityShopDepletion(db, gameData, shop, now);
    expect(depleted).toBeTruthy();
    const after = ensureCityState(db, gameData, 'zarya', now)!;
    expect(after.prosperity).toBeLessThan(before.prosperity);
    // Same day: no double penalty.
    expect(
      recordCityShopDepletion(db, gameData, shop, now),
    ).toBeNull();
  });
});

describe('v0.89 prosperity-gated stock and daily report', () => {
  it('unlocks extra crafting resources on the shelves by prosperity threshold', async () => {
    const shop = getShop(gameData, 'zarya_shop')!;
    ensureCityState(db, gameData, 'zarya', Date.now());
    db.prepare('UPDATE city_prosperity SET prosperity = 40 WHERE location_id = ?').run('zarya');
    prepareShopStock(db, gameData, shop, Date.now());
    let states = getShopState(db, shop.id);
    expect(states.find((row) => row.itemId === 'resin')?.stock ?? 0).toBe(0);
    expect(states.find((row) => row.itemId === 'heavy_alloy')?.stock ?? 0).toBe(0);

    ensureCityState(db, gameData, 'zarya', Date.now());
    db.prepare('UPDATE city_prosperity SET prosperity = 70 WHERE location_id = ?').run('zarya');
    applyCityProsperityStock(db, gameData, shop, Date.now(), false);
    states = getShopState(db, shop.id);
    expect(states.find((row) => row.itemId === 'resin')!.stock).toBeGreaterThan(0);
    expect(states.find((row) => row.itemId === 'steel_ingot')!.stock).toBeGreaterThan(0);
    expect(states.find((row) => row.itemId === 'heavy_alloy')?.stock ?? 0).toBe(0);

    const buy = buyItem(db, gameData, shop.id, 'resin', 1);
    expect(buy.ok).toBe(true);
    if (buy.ok) expect(buy.inventory.find((row) => row.itemId === 'resin')?.qty).toBe(1);

    updateCharacter(db, { id: 1, money: 1000 });
    db.prepare('UPDATE city_prosperity SET prosperity = 88 WHERE location_id = ?').run('zarya');
    applyCityProsperityStock(db, gameData, shop, Date.now(), false);
    states = getShopState(db, shop.id);
    expect(states.find((row) => row.itemId === 'heavy_alloy')!.stock).toBeGreaterThan(0);
    expect(CITY_PROSPERITY_GOODS.length).toBe(6);
  });

  it('sends the mayor report once per city per game day', () => {
    setHomeCity(db, gameData, 'zarya', 1);
    const now = Date.now();
    ensureCityState(db, gameData, 'zarya', now);
    const row = addItem(db, 'scrap_metal', 2);
    const shop = getShop(gameData, 'zarya_shop')!;
    prepareShopStock(db, gameData, shop, now);
    sellItem(db, gameData, shop.id, row.id);
    const report = takeCityDailyReport(db, gameData, Date.now());
    expect(report).toBeTruthy();
    expect(report?.cityId).toBe('zarya');
    expect(report?.messageKey).toBe('ui.city.report.valued');
    expect(report?.unlocked.length).toBeGreaterThan(0);
    expect(takeCityDailyReport(db, gameData, Date.now())).toBeNull();
    const next = takeCityDailyReport(db, gameData, Date.now() + CITY_PERIOD_MS);
    expect(next).toBeTruthy();
  });

  it('records crime defense directly for units above the city baseline', () => {
    const before = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    const result = recordCityCrimeDefense(db, gameData, 'zarya', 20, 1_000_000);
    expect(result?.points).toBeGreaterThan(0);
    const after = ensureCityState(db, gameData, 'zarya', 1_000_000)!;
    expect(after.crime).toBeLessThan(before.crime);
  });
});
