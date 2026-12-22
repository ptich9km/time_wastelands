// v0.48: local garrison materialization. The aggregate garrison becomes a real
// squad, and a won assault writes the new controller back to the strategy layer.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { garrisonRoutes } from '../server/api/garrison';
import {
  applyGarrisonDefeat,
  applyGarrisonVictory,
  buildGarrisonMobs,
  garrisonMobId,
  garrisonMobsForState,
  garrisonSquadSize,
} from '../server/game/world/garrison';
import { ensureStrategySeeded, ensureStrategyTick } from '../server/game/world/strategy';
import { getFactionStrategy, getLocationStrategy } from '../server/db/strategy-repo';
import { listFeedEvents } from '../server/db/feed-repo';
import { getBattle } from '../server/db/battle-repo';
import { processBattleAction } from '../server/game/battle/service';
import { syncAfterBattle } from '../server/game/battle/sync';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Штурмовик',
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

describe('v0.48 garrison squad', () => {
  it('turns a strength number into a small unique squad', () => {
    const location = gameData.world.locations.find((loc) => loc.id === 'soviet_base')!;
    expect(garrisonSquadSize(0)).toBe(0);
    expect(garrisonSquadSize(80)).toBe(6);
    const mobs = buildGarrisonMobs(gameData, location, 'soviet', 80);
    expect(mobs).toHaveLength(6);
    expect(new Set(mobs.map((mob) => mob.id)).size).toBe(6);
    expect(mobs[0]!.id).toBe(garrisonMobId(location.id, 0));
    expect(mobs[0]!.tags).toContain('garrison_captain');
    expect(mobs[1]!.tags).toContain('garrison_guard');
    expect(mobs[0]!.tags).toContain('faction:soviet');
    expect(mobs[0]!.hp).toBeGreaterThan(mobs[1]!.hp);
    const neutral = buildGarrisonMobs(gameData, location, null, 20);
    expect(neutral[0]!.tags).toContain('neutral');
    expect(neutral[0]!.nameKey).toBe('mob.garrison_militia.name');
  });

  it('reconstructs the same squad from battle context', () => {
    const location = gameData.world.locations.find((loc) => loc.id === 'soviet_base')!;
    const state = {
      context: {
        garrisonLocationId: location.id,
        garrisonControllerId: 'soviet',
        garrisonStrength: 40,
      },
    } as unknown as BattleState;
    const mobs = garrisonMobsForState(state, gameData);
    expect(mobs.map((mob) => mob.id)).toEqual(
      buildGarrisonMobs(gameData, location, 'soviet', 40).map((mob) => mob.id),
    );
  });
});

describe('v0.48 garrison assault', () => {
  it('starts a real siege battle with the garrison wave', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/soviet_base/garrison/attack',
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    expect(body.locationId).toBe('soviet_base');
    expect(body.controllerId).toBe('soviet');
    // v1.72: a city siege is a chain of rooms starting with the garrison wave.
    expect(body.siege).toMatchObject({ room: 0 });
    expect(body.siege.rooms).toBeGreaterThanOrEqual(2);
    expect(body.squad.length).toBeGreaterThan(0);
    expect(body.battleId).toBeTruthy();
  });

  it('keeps the synthetic garrison resolvable during an enemy turn', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/soviet_base/garrison/attack',
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(201);
    const state = getBattle(db, res.json().battleId)!;
    const result = processBattleAction({
      db,
      gameData,
      state,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects an assault on the character own faction', async () => {    db.prepare('UPDATE characters SET faction_id = ? WHERE id = 1').run('soviet');
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/soviet_base/garrison/attack',
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('own_faction');
  });

  it('lets a faction claim neutral ground locally', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/ash_road/garrison/attack',
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().controllerId).toBeNull();
    expect(res.json().squad.length).toBeGreaterThan(0);
  });

  it('rejects a neutral character claiming neutral ground', async () => {
    db.prepare('UPDATE characters SET faction_id = NULL, location_id = ? WHERE id = 1').run('ash_road');
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/ash_road/garrison/attack',
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('no_faction');
  });

  it('allows a city siege inside a city safe zone', async () => {
    // v1.72: cities are safe zones for ordinary attacks, but the siege route
    // is the sanctioned exception. Zarya has no garrison in a fresh save, so
    // the route answers no_garrison instead of safe_zone.
    updateCharacter(db, { id: 1, location_id: 'zarya' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/location/zarya/garrison/attack',
      payload: {},
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().siege).toBeTruthy();
  });

  it('applies the capture through the host sync pipeline after the final room', async () => {
    const started = await app.inject({
      method: 'POST',
      url: '/api/location/soviet_base/garrison/attack',
      payload: {},
    });
    expect(started.statusCode, started.body).toBe(201);
    const state = getBattle(db, started.json().battleId)!;
    // v1.72: a city falls only in the final room; jump straight to it.
    state.context.siegeRoom = (state.context.siegeRooms ?? 1) - 1;
    state.status = 'victory';
    for (const participant of state.participants) {
      if (participant.kind === 'mob') participant.hp = 0;
    }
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
  });

  it('writes a won assault back to the strategic controller', () => {    const before = getLocationStrategy(db, 'soviet_base')!;
    expect(before.controllerId).toBe('soviet');
    const state = {
      status: 'victory',
      context: {
        garrisonLocationId: 'soviet_base',
        garrisonControllerId: 'soviet',
        garrisonStrength: before.garrison,
      },
    } as unknown as BattleState;
    const result = applyGarrisonVictory(db, gameData.world, state, 'usa');
    expect(result).not.toBeNull();
    const after = getLocationStrategy(db, 'soviet_base')!;
    expect(after.controllerId).toBe('usa');
    expect(after.garrison).toBe(Math.max(1, Math.floor(before.garrison * 0.35)));
    expect(
      listFeedEvents(db).some((event) => event.kind === 'faction_capture'),
    ).toBe(true);
    expect(getCharacter(db)!.location_id).toBe('soviet_base');
  });

  it('reduces a garrison on defeat and replenishes it on the strategic tick', () => {
    const before = getLocationStrategy(db, 'soviet_base')!;
    const defeatState = {
      status: 'defeat',
      context: {
        garrisonLocationId: 'soviet_base',
        garrisonControllerId: 'soviet',
        garrisonStrength: before.garrison,
      },
    } as unknown as BattleState;
    const defeated = applyGarrisonDefeat(db, gameData.world, defeatState);
    expect(defeated?.garrison).toBe(Math.max(1, Math.floor(before.garrison * 0.9)));
    expect(getLocationStrategy(db, 'soviet_base')!.garrison).toBe(defeated?.garrison);

    // After a capture, the new owner's supplies pay for reinforcements.
    const victoryState = {
      status: 'victory',
      context: {
        garrisonLocationId: 'soviet_base',
        garrisonControllerId: 'soviet',
        garrisonStrength: before.garrison,
      },
    } as unknown as BattleState;
    applyGarrisonVictory(db, gameData.world, victoryState, 'usa');
    const captured = getLocationStrategy(db, 'soviet_base')!;
    const usa = getFactionStrategy(db, 'usa')!;
    expect(usa.supplies).toBeGreaterThan(10);
    ensureStrategyTick(
      db,
      gameData,
      1_000,
      () => 0.9,
      new Set(['soviet_base']),
    );
    expect(getLocationStrategy(db, 'soviet_base')!.garrison).toBeGreaterThan(
      captured.garrison,
    );
  });
});
