// v0.63: procedural expeditions. Offers are deterministic per window, a run
// advances one room per victory and the last room pays the completion bonus.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { installCharacterContext } from '../server/api/auth';
import { expeditionRoutes } from '../server/api/expeditions';
import { getExpeditionRun, getActiveExpeditionRun } from '../server/db/expedition-repo';
import { getBattle, markFinished } from '../server/db/battle-repo';
import { syncAfterBattle } from '../server/game/battle/sync';
import {
  EXPEDITION_WINDOW_MS,
  combineEffects,
  pickExpeditionMobs,
  rollExpeditionOffers,
} from '../server/game/world/expeditions';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const config = gameData.expeditions!;

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData);
  installCharacterContext(app);
  await app.register(expeditionRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

function makeCharacter(locationId = 'ash_fields') {
  return createCharacter(db, {
    name: 'Рейдер',
    startLocationId: locationId,
    items: gameData.items.items,
    newGame: true,
  });
}

function location(id: string) {
  return gameData.world.locations.find((entry) => entry.id === id)!;
}

function winBattle(battleId: string): void {
  const state = getBattle(db, battleId)!;
  state.status = 'victory';
  for (const participant of state.participants) {
    if (participant.kind === 'mob') participant.hp = 0;
  }
  syncAfterBattle({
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
  markFinished(db, battleId, 'victory');
}

describe('v0.63 expedition generation', () => {
  it('keeps offers stable inside one window', () => {
    const character = makeCharacter('ash_fields');
    const now = 1_800_000_000_000;
    const loc = location('ash_fields');
    const first = rollExpeditionOffers({
      character,
      location: loc,
      config,
      now,
    });
    const second = rollExpeditionOffers({
      character,
      location: loc,
      config,
      now: now + 60_000,
    });
    expect(first.map((offer) => offer.id)).toEqual(second.map((offer) => offer.id));
    expect(first.map((offer) => offer.modifierIds)).toEqual(
      second.map((offer) => offer.modifierIds),
    );
    const nextWindow = rollExpeditionOffers({
      character,
      location: loc,
      config,
      now: now + EXPEDITION_WINDOW_MS,
    });
    expect(nextWindow[0]!.id).not.toBe(first[0]!.id);
  });

  it('combines modifiers additively and multiplicatively', () => {
    const modifiers = [
      config.modifiers.find((entry) => entry.id === 'swarm')!,
      config.modifiers.find((entry) => entry.id === 'rich')!,
      config.modifiers.find((entry) => entry.id === 'deep')!,
    ];
    const effects = combineEffects(modifiers);
    expect(effects.extraMobs).toBe(2);
    expect(effects.levelBonus).toBe(3);
    expect(effects.moneyMultTotal).toBeCloseTo(1.6 * 1.25);
  });

  it('caps the mob band by character level and respects extra mobs', () => {
    const character = makeCharacter('ash_fields');
    const loc = location('ash_fields');
    const swarm = [config.modifiers.find((entry) => entry.id === 'swarm')!];
    const setup = pickExpeditionMobs({
      gameData,
      location: loc,
      character,
      modifiers: swarm,
      room: 1,
      rng: () => 0.1,
    });
    // 2 base + room 1 + swarm 2 = 5.
    expect(setup.mobIds).toHaveLength(5);
    for (const mobId of setup.mobIds) {
      const mob = gameData.mobs.mobs.find((entry) => entry.id === mobId)!;
      expect(mob.level).toBeLessThanOrEqual(character.level + 1);
    }
    expect(setup.isElite.every((flag) => flag === false)).toBe(true);
  });

  it('marks the first mob golden or elite when the modifier asks', () => {
    const character = makeCharacter('ash_fields');
    const loc = location('ash_fields');
    for (const modifierId of ['elite', 'golden']) {
      const setup = pickExpeditionMobs({
        gameData,
        location: loc,
        character,
        modifiers: [config.modifiers.find((entry) => entry.id === modifierId)!],
        room: 0,
        rng: () => 0.4,
      });
      if (modifierId === 'elite') {
        expect(setup.isElite[0]).toBe(true);
        expect(setup.isGolden.every((flag) => flag === false)).toBe(true);
      } else {
        expect(setup.isGolden[0]).toBe(true);
      }
    }
  });
});

describe('v0.63 expedition runs', () => {
  it('refuses to start in a safe city', async () => {
    makeCharacter('zarya');
    const res = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: '0:0' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('not_here');
  });

  it('runs three fights, advances the run and pays the bonus at the end', async () => {
    makeCharacter('ash_fields');
    const list = await app.inject({ method: 'GET', url: '/api/expeditions' });
    expect(list.statusCode).toBe(200);
    const offers = list.json().offers as Array<{ id: string; rewardMoney: number }>;
    expect(offers).toHaveLength(config.offerCount);
    const offer = offers[0]!;

    const started = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id, lang: 'ru' },
    });
    expect(started.statusCode, started.body).toBe(201);
    const run = getActiveExpeditionRun(db, 1)!;
    expect(run.cleared).toBe(0);

    winBattle(started.json().battle.id);
    expect(getExpeditionRun(db, run.id)!.cleared).toBe(1);

    const next = await app.inject({
      method: 'POST',
      url: '/api/expeditions/next',
      payload: { lang: 'ru' },
    });
    expect(next.statusCode, next.body).toBe(201);
    winBattle(next.json().battle.id);
    expect(getExpeditionRun(db, run.id)!.cleared).toBe(2);

    const last = await app.inject({
      method: 'POST',
      url: '/api/expeditions/next',
      payload: { lang: 'ru' },
    });
    expect(last.statusCode, last.body).toBe(201);
    const before = getCharacter(db)!.money;
    winBattle(last.json().battle.id);
    const finished = getExpeditionRun(db, run.id)!;
    expect(finished.status).toBe('completed');
    expect(finished.cleared).toBe(finished.roomsTotal);
    expect(getCharacter(db)!.money).toBe(before + offer.rewardMoney);
    expect(getActiveExpeditionRun(db, 1)).toBeNull();
  });

  it('fails the run on a lost fight', async () => {
    makeCharacter('ash_fields');
    const list = await app.inject({ method: 'GET', url: '/api/expeditions' });
    const offer = list.json().offers[0] as { id: string };
    const started = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id },
    });
    const battleId = started.json().battle.id;
    const state = getBattle(db, battleId)!;
    state.status = 'defeat';
    syncAfterBattle({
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
    markFinished(db, battleId, 'defeat');
    const run = db
      .prepare('SELECT status FROM expedition_runs WHERE character_id = 1 ORDER BY id DESC LIMIT 1')
      .get() as { status: string };
    expect(run.status).toBe('failed');
    expect(getActiveExpeditionRun(db, 1)).toBeNull();
  });

  it('fails the run when the player flees or abandons the battle', async () => {
    makeCharacter('ash_fields');
    const list = await app.inject({ method: 'GET', url: '/api/expeditions' });
    const offer = list.json().offers[0] as { id: string };
    const started = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id },
    });
    const battleId = started.json().battle.id;
    const state = getBattle(db, battleId)!;
    state.status = 'fled';
    state.result = 'fled';
    state.phase = 'finished';
    state.log.push({
      round: state.round,
      actor: 'player',
      type: 'flee',
      text: 'player fled',
      createdAt: new Date().toISOString(),
    });
    syncAfterBattle({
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
    markFinished(db, battleId, 'fled');
    const run = db
      .prepare('SELECT status FROM expedition_runs WHERE character_id = 1 ORDER BY id DESC LIMIT 1')
      .get() as { status: string };
    expect(run.status).toBe('failed');
    expect(getActiveExpeditionRun(db, 1)).toBeNull();
    const retry = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id },
    });
    expect(retry.statusCode).toBe(429);
    expect(retry.json().error).toBe('cooldown');
    expect(Date.parse(retry.json().availableAt)).toBeGreaterThan(Date.now());
  });

  it('blocks a second run while one is active', async () => {
    makeCharacter('ash_fields');
    const list = await app.inject({ method: 'GET', url: '/api/expeditions' });
    const offer = list.json().offers[0] as { id: string };
    await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/expeditions/start',
      payload: { offerId: offer.id },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('run_active');
  });

  it('reports the safe-location reason through GET', async () => {
    makeCharacter('zarya');
    const res = await app.inject({ method: 'GET', url: '/api/expeditions' });
    expect(res.statusCode).toBe(200);
    expect(res.json().offers).toEqual([]);
    expect(res.json().eligible).toBe(false);
  });
});
