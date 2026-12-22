// v0.62: capturing a location pays a trophy and a daily income while the
// faction still holds the place. Losing the location stops the flow.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { garrisonRoutes } from '../server/api/garrison';
import { ensureStrategySeeded } from '../server/game/world/strategy';
import { getBattle } from '../server/db/battle-repo';
import { getLocationStrategy, saveLocationStrategy } from '../server/db/strategy-repo';
import { syncAfterBattle } from '../server/game/battle/sync';
import {
  TERRITORY_DAY_MS,
  captureIncomePerDay,
  captureMoney,
  collectTerritoryIncome,
  recordCapture,
  territoryView,
} from '../server/game/world/territory';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Наместник',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  ensureStrategySeeded(db, gameData);
  updateCharacter(db, {
    id: 1,
    location_id: 'soviet_base',
    faction_id: 'usa',
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  await app.register(garrisonRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

function location(id: string) {
  return gameData.world.locations.find((entry) => entry.id === id)!;
}

/** Direct capture tests need the faction to actually hold the place. */
function hold(id: string, factionId = 'usa') {
  saveLocationStrategy(db, {
    ...getLocationStrategy(db, id)!,
    controllerId: factionId,
  });
}

describe('v0.62 territory capture', () => {
  it('pays the trophy once and keeps the location record', () => {
    const loc = location('soviet_base');
    const first = recordCapture(db, 1, loc);
    expect(first.firstTime).toBe(true);
    expect(first.money).toBe(captureMoney(loc));
    expect(first.incomePerDay).toBe(captureIncomePerDay(loc));

    const second = recordCapture(db, 1, loc);
    expect(second.firstTime).toBe(false);
    expect(second.money).toBe(0);
  });

  it('counts a capture only while the faction still controls it', () => {
    const loc = location('soviet_base');
    recordCapture(db, 1, loc);
    hold('soviet_base');
    let view = territoryView(db, getCharacter(db)!, gameData.world);
    expect(view.captures).toHaveLength(1);
    expect(view.captures[0]!.active).toBe(true);
    expect(view.totalPerDay).toBe(captureIncomePerDay(loc));

    saveLocationStrategy(db, {
      ...getLocationStrategy(db, 'soviet_base')!,
      controllerId: 'soviet',
    });
    view = territoryView(db, getCharacter(db)!, gameData.world);
    expect(view.captures[0]!.active).toBe(false);
    expect(view.totalPerDay).toBe(0);
  });

  it('pays one day at a time, caps catch-up and stops on lost control', () => {
    const loc = location('soviet_base');
    recordCapture(db, 1, loc, 0);
    hold('soviet_base');
    const day = TERRITORY_DAY_MS;

    let result = collectTerritoryIncome({
      db,
      character: getCharacter(db)!,
      world: gameData.world,
      now: day - 1,
    });
    expect(result.paid).toBe(0);

    result = collectTerritoryIncome({
      db,
      character: getCharacter(db)!,
      world: gameData.world,
      now: day,
    });
    expect(result.paid).toBe(captureIncomePerDay(loc));

    result = collectTerritoryIncome({
      db,
      character: getCharacter(db)!,
      world: gameData.world,
      now: day * 30,
    });
    // Caught up at most four days, not the whole month.
    expect(result.paid).toBe(captureIncomePerDay(loc) * 4);

    saveLocationStrategy(db, {
      ...getLocationStrategy(db, 'soviet_base')!,
      controllerId: 'soviet',
    });
    result = collectTerritoryIncome({
      db,
      character: getCharacter(db)!,
      world: gameData.world,
      now: day * 60,
    });
    expect(result.paid).toBe(0);
  });

  it('pays a trophy on a real won garrison assault', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/api/location/soviet_base/garrison/attack',
      payload: {},
    });
    expect(started.statusCode, started.body).toBe(201);
    const state = getBattle(db, started.json().battleId)!;
    // v1.72: the city is taken only in the final siege room.
    state.context.siegeRoom = (state.context.siegeRooms ?? 1) - 1;
    state.status = 'victory';
    for (const participant of state.participants) {
      if (participant.kind === 'mob') participant.hp = 0;
    }
    const before = getCharacter(db)!.money;
    const result = syncAfterBattle({
      db,
      state,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.5,
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
      dungeons: gameData.dungeons.dungeons,
      missions: gameData.missions?.missions ?? [],
      militaryRanks: gameData.militaryRanks?.ranks ?? [],
      contracts: gameData.contracts?.contracts ?? [],
      armorSets: gameData.armorSets?.sets ?? [],
    });
    expect(result).toBeTruthy();
    expect(getLocationStrategy(db, 'soviet_base')!.controllerId).toBe('usa');
    const row = db
      .prepare('SELECT * FROM character_captures WHERE character_id = 1 AND location_id = ?')
      .get('soviet_base') as { location_id: string } | undefined;
    expect(row?.location_id).toBe('soviet_base');
    const after = getCharacter(db)!.money;
    expect(after).toBeGreaterThan(before);
    expect(
      result.logEntries.some((entry) => entry.text.includes('Трофей')),
    ).toBe(true);
  });
});
