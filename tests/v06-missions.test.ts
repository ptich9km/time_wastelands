// v0.6: enlistment-office missions — fee, kit, run progression, payouts and
// the API surface.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, countItem, equipItem } from '../server/db/inventory-repo';
import { getReputation } from '../server/db/faction-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  acceptMission,
  canAcceptMission,
  completeMission,
  failMissionRun,
  getActiveMissionRun,
  getMission,
  getMissionCompletions,
  getMissionCooldownUntil,
  MISSION_COOLDOWN_MS,
} from '../server/game/entities/mission';
import { syncMilitaryRanks } from '../server/game/entities/military';
import { startBattle } from '../server/game/battle/service';
import { syncAfterBattle } from '../server/game/battle/sync';
import { runWithCharacter } from '../server/db/context';
import { missionRoutes } from '../server/api/missions';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const MISSIONS = gameData.missions!.missions;
setI18n(loadI18n(DATA_DIR));

function mission(id: string) {
  const found = getMission(id, MISSIONS);
  expect(found).toBeTruthy();
  return found!;
}

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  const character = createCharacter(db, { name: 'Боец', startLocationId: 'soviet_base' });
  // Missions require an equipped weapon (same guard as the Arena).
  const pipe = addItem(db, 'rusty_pipe', 1, null, [], true);
  equipItem(db, character, pipe.id, gameData);
  updateCharacter(db, {
    id: 1,
    level: 2,
    location_id: 'soviet_base',
    money: 100,
    perk_points: 0,
  });
  return db;
}

describe('missions: rules', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('level band and location are enforced', () => {
    const character = updateCharacter(db, { id: 1, level: 2, location_id: 'soviet_base' })!;
    expect(canAcceptMission(db, character, mission('clear_warehouse'))).toEqual({ ok: true });
    // Same office, but the band starts at level 7.
    expect(canAcceptMission(db, character, mission('rescue_hostages'))).toEqual({
      ok: false,
      error: 'level',
    });
    // Another office is checked before the level band.
    expect(canAcceptMission(db, character, mission('purge_lab'))).toEqual({
      ok: false,
      error: 'not_in_location',
    });

    const away = updateCharacter(db, { id: 1, location_id: 'ash_road' })!;
    expect(canAcceptMission(db, away, mission('clear_warehouse'))).toEqual({
      ok: false,
      error: 'not_in_location',
    });
  });

  it('rank-gated operations stay locked until the mission ladder catches up', () => {
    const character = updateCharacter(db, {
      id: 1,
      level: 2,
      location_id: 'pepel',
      money: 200,
    })!;
    const gated = mission('pepel_highway');
    expect(gated.minRank).toBe(1);
    expect(canAcceptMission(db, character, gated, 0)).toEqual({
      ok: false,
      error: 'rank',
    });
    expect(canAcceptMission(db, character, gated, 1)).toEqual({ ok: true });

    // One completed operation promotes the character to private and unlocks it.
    db.prepare(
      `INSERT INTO character_missions
         (character_id, mission_id, completions, first_completed_at, last_completed_at)
       VALUES (1, 'clear_warehouse', 1, ?, ?)`,
    ).run(new Date().toISOString(), new Date().toISOString());
    const military = syncMilitaryRanks(db, gameData.militaryRanks!.ranks);
    expect(military.rank?.rank).toBe(1);
    expect(canAcceptMission(db, getCharacter(db)!, gated, military.rank?.rank ?? 0)).toEqual({
      ok: true,
    });
  });

  it('lets an overleveled character repeat lower-band operations to earn the missing rank', () => {
    // Level 4, one completion (rank 1) at the Soviet base: the 4-6 band needs
    // rank 2, so the 1-3 band must stay open as the catch-up path.
    const character = updateCharacter(db, {
      id: 1,
      level: 4,
      location_id: 'soviet_base',
      money: 500,
    })!;
    expect(canAcceptMission(db, character, mission('clear_warehouse'), 1)).toEqual({ ok: true });
    expect(canAcceptMission(db, character, mission('clear_ash_road'), 1)).toEqual({
      ok: false,
      error: 'rank',
    });
    expect(canAcceptMission(db, character, mission('clear_ash_road'), 2)).toEqual({ ok: true });
    // Below the minimum level is still rejected.
    const low = updateCharacter(db, { id: 1, level: 4, location_id: 'soviet_base' })!;
    expect(canAcceptMission(db, low, mission('rescue_hostages'), 4)).toEqual({
      ok: false,
      error: 'level',
    });
  });

  it('the fee is required in character money, not in army_tag items', () => {
    updateCharacter(db, { id: 1, money: 0 });
    addItem(db, 'army_tag', 500);
    const broke = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    expect(canAcceptMission(db, broke, mission('clear_ash_road'), 2)).toEqual({
      ok: false,
      error: 'no_fee',
    });
    const funded = updateCharacter(db, { id: 1, money: 80 })!;
    expect(canAcceptMission(db, funded, mission('clear_ash_road'), 2)).toEqual({ ok: true });
  });

  it('every mission kit is covered by its fee', () => {
    const price = (id: string) =>
      gameData.items.items.find((item) => item.id === id)!.price;
    for (const m of MISSIONS) {
      const kitValue = m.kit.reduce(
        (sum, entry) => sum + price(entry.itemId) * entry.qty,
        0,
      );
      expect(kitValue, m.id).toBeLessThanOrEqual(m.fee);
    }
  });
});

describe('missions: run', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
  });
  afterEach(() => db.close());

  it('acceptMission takes the fee, issues the kit and opens room 0', () => {
    const character = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    const m = mission('clear_ash_road');
    const medkitsBefore = countItem(db, 'medkit');
    const tagsBefore = countItem(db, 'army_tag');
    const result = acceptMission(db, character, m, 2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(freshMoney(db)).toBe(20);
    expect(countItem(db, 'army_tag')).toBe(tagsBefore);
    expect(countItem(db, 'medkit')).toBe(medkitsBefore + 1);
    expect(result.run.missionId).toBe('clear_ash_road');
    expect(result.run.currentRoom).toBe(0);
    expect(result.run.status).toBe('active');
    expect(getActiveMissionRun(db)?.id).toBe(result.run.id);

    // A second application while the run is active is rejected.
    expect(acceptMission(db, character, m, 2)).toEqual({
      ok: false,
      error: 'already_in_mission',
    });
  });

  it('a mission battle carries its context and fights on the battlefield', () => {
    const character = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    const m = mission('clear_ash_road');
    const accepted = acceptMission(db, character, m, 2);
    if (!accepted.ok) throw new Error(accepted.error);

    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: m.rooms[0].mobIds,
      lang: 'ru',
      maxMobs: 5,
      mission: {
        id: m.id,
        runId: accepted.run.id,
        room: accepted.run.currentRoom,
        locationId: m.battleLocationId,
      },
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    expect(started.state.context.missionId).toBe('clear_ash_road');
    expect(started.state.context.missionRunId).toBe(accepted.run.id);
    expect(started.state.context.missionRoom).toBe(0);
    expect(started.state.context.locationId).toBe(m.battleLocationId);
    // The character still stands at the office; the battlefield is context only.
    const fresh = updateCharacter(db, { id: 1 });
    expect(fresh!.location_id).toBe('soviet_base');
  });

  it('a mob fleeing does not abort the operation', () => {
    const character = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    const m = mission('clear_ash_road');
    const accepted = acceptMission(db, character, m, 2);
    if (!accepted.ok) throw new Error(accepted.error);
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: m.rooms[0].mobIds,
      lang: 'ru',
      maxMobs: 5,
      mission: {
        id: m.id,
        runId: accepted.run.id,
        room: accepted.run.currentRoom,
        locationId: m.battleLocationId,
      },
    });
    if (!started.ok) throw new Error(started.error);
    const state = started.state;
    state.status = 'fled';
    state.result = 'fled';
    state.phase = 'finished';
    state.log.push({
      round: state.round,
      actor: 'mob_1',
      type: 'flee',
      text: 'mob fled',
      createdAt: new Date().toISOString(),
    });
    runWithCharacter(character.id, () =>
      syncAfterBattle({
        db,
        state,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config: gameData.battleConfig,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
        rng: () => 0,
        perks: gameData.perks.perks,
        professions: gameData.professions.professions,
        quests: gameData.quests.quests,
        dungeons: gameData.dungeons.dungeons,
        missions: gameData.missions?.missions ?? [],
      }),
    );
    expect(getActiveMissionRun(db)).not.toBeNull();
  });

  it('a player flee still aborts the operation', () => {
    const character = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    const m = mission('clear_ash_road');
    const accepted = acceptMission(db, character, m, 2);
    if (!accepted.ok) throw new Error(accepted.error);
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: m.rooms[0].mobIds,
      lang: 'ru',
      maxMobs: 5,
      mission: {
        id: m.id,
        runId: accepted.run.id,
        room: accepted.run.currentRoom,
        locationId: m.battleLocationId,
      },
    });
    if (!started.ok) throw new Error(started.error);
    const state = started.state;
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
    runWithCharacter(character.id, () =>
      syncAfterBattle({
        db,
        state,
        items: gameData.items.items,
        mobs: gameData.mobs.mobs,
        config: gameData.battleConfig,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
        rng: () => 0,
        perks: gameData.perks.perks,
        professions: gameData.professions.professions,
        quests: gameData.quests.quests,
        dungeons: gameData.dungeons.dungeons,
        missions: gameData.missions?.missions ?? [],
      }),
    );
    expect(getActiveMissionRun(db)).toBeNull();
  });

  it('completion pays money, reputation and items every time, the perk once', () => {
    const character = updateCharacter(db, { id: 1, level: 5, location_id: 'soviet_base' })!;
    const m = mission('clear_ash_road');
    const moneyBefore = freshMoney(db);
    const repBefore = getReputation(db, m.factionId);
    const ammoBefore = countItem(db, 'ammo_medium');

    const first = acceptMission(db, character, m, 2);
    if (!first.ok) throw new Error(first.error);
    const firstDone = completeMission(db, m, first.run);
    expect(firstDone.ok).toBe(true);
    if (!firstDone.ok) return;
    expect(firstDone.rewards.first).toBe(true);
    expect(firstDone.rewards.perkPoints).toBe(1);
    expect(firstDone.rewards.money).toBe(650);
    // 100 → −80 fee → +650 payout = 670.
    expect(freshMoney(db)).toBe(moneyBefore + 570);
    expect(getReputation(db, m.factionId)).toBe(repBefore + 10);
    expect(countItem(db, 'ammo_medium')).toBe(ammoBefore + 2);
    expect(getMissionCompletions(db).get(m.id)).toBe(1);

    // v1.38: the completed mission is on a 2-hour cooldown.
    const blocked = acceptMission(db, character, m, 2);
    expect(blocked).toEqual({ ok: false, error: 'cooldown' });
    const recent = getMissionCooldownUntil(db, m.id);
    expect(recent).toBeTruthy();
    expect(Date.parse(recent!) - Date.now()).toBeLessThanOrEqual(MISSION_COOLDOWN_MS);
    expect(Date.parse(recent!) - Date.now()).toBeGreaterThan(MISSION_COOLDOWN_MS - 5000);

    // After the 2-hour recharge the same mission can be repeated.
    db.prepare(
      `UPDATE character_missions SET last_completed_at = ?
       WHERE character_id = 1 AND mission_id = ?`,
    ).run(new Date(Date.now() - MISSION_COOLDOWN_MS - 1000).toISOString(), m.id);
    const second = acceptMission(db, character, m, 2);
    if (!second.ok) throw new Error(second.error);
    const secondDone = completeMission(db, m, second.run);
    expect(secondDone.ok).toBe(true);
    if (!secondDone.ok) return;
    expect(secondDone.rewards.first).toBe(false);
    expect(secondDone.rewards.perkPoints).toBe(0);
    // Two full cycles: 100 − 2×80 + 2×650 = 1240.
    expect(freshMoney(db)).toBe(moneyBefore + 1140);
    expect(getMissionCompletions(db).get(m.id)).toBe(2);
  });

  it('failMissionRun closes the run and frees the character', () => {
    const character = updateCharacter(db, { id: 1, level: 2, location_id: 'soviet_base' })!;
    const accepted = acceptMission(db, character, mission('clear_warehouse'));
    if (!accepted.ok) throw new Error(accepted.error);
    failMissionRun(db, accepted.run.id);
    expect(getActiveMissionRun(db)).toBeNull();
  });

  it('a mission cannot start while a dungeon run is active', () => {
    db.prepare(
      `INSERT INTO dungeon_runs (character_id, dungeon_id, current_room, status)
       VALUES (1, 'deep_mine_dungeon', 0, 'active')`,
    ).run();
    const character = updateCharacter(db, { id: 1, level: 2, location_id: 'soviet_base' })!;
    expect(canAcceptMission(db, character, mission('clear_warehouse'))).toEqual({
      ok: false,
      error: 'active_dungeon_run',
    });
  });
});

function freshMoney(db: Database.Database): number {
  const row = db.prepare('SELECT money FROM characters WHERE id = 1').get() as {
    money: number;
  };
  return row.money;
}

describe('missions: API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(missionRoutes);
  });
  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/missions lists the office catalog with canAccept', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/missions' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      officeLocationId: string | null;
      missions: Array<{ id: string; canAccept: boolean; reason?: string; minRank: number }>;
      military: { totalMissions: number; rank: unknown };
      run: unknown;
    };
    expect(body.officeLocationId).toBe('soviet_base');
    expect(body.missions).toHaveLength(86);
    expect(body.military.totalMissions).toBe(0);
    expect(body.missions.find((m) => m.id === 'pepel_highway')!.minRank).toBe(1);
    expect(body.run).toBeNull();
    const clear = body.missions.find((m) => m.id === 'clear_warehouse')!;
    expect(clear.canAccept).toBe(true);
    const rescuers = body.missions.find((m) => m.id === 'rescue_hostages')!;
    expect(rescuers.canAccept).toBe(false);
    expect(rescuers.reason).toBe('level');
  });

  it('POST /api/missions/accept then /exit', async () => {
    const accept = await app.inject({
      method: 'POST',
      url: '/api/missions/accept',
      payload: { missionId: 'clear_warehouse' },
    });
    expect(accept.statusCode).toBe(200);
    const accepted = accept.json() as { run: { id: number; status: string } };
    expect(accepted.run.status).toBe('active');

    const list = await app.inject({ method: 'GET', url: '/api/missions' });
    expect((list.json() as { run: { id: number } }).run.id).toBe(accepted.run.id);

    const exit = await app.inject({ method: 'POST', url: '/api/missions/exit' });
    expect(exit.statusCode).toBe(200);
    expect(getActiveMissionRun(db)).toBeNull();
  });

  it('POST /api/missions/next refuses to start away from the office', async () => {
    const accept = await app.inject({
      method: 'POST',
      url: '/api/missions/accept',
      payload: { missionId: 'clear_warehouse' },
    });
    expect(accept.statusCode).toBe(200);
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const next = await app.inject({
      method: 'POST',
      url: '/api/missions/next',
      payload: { lang: 'ru' },
    });
    expect(next.statusCode).toBe(400);
    expect((next.json() as { error: string }).error).toBe('not_in_location');
  });

  it('GET /api/missions exposes the two-hour cooldown until timestamp', async () => {
    const completedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO character_missions
         (character_id, mission_id, completions, first_completed_at, last_completed_at)
       VALUES (1, 'clear_warehouse', 1, ?, ?)`,
    ).run(completedAt, completedAt);
    const res = await app.inject({ method: 'GET', url: '/api/missions' });
    const clear = (res.json() as {
      missions: Array<{
        id: string;
        canAccept: boolean;
        reason?: string;
        cooldownUntil: string | null;
      }>;
    }).missions.find((entry) => entry.id === 'clear_warehouse')!;
    expect(clear.canAccept).toBe(false);
    expect(clear.reason).toBe('cooldown');
    expect(clear.cooldownUntil).toBe(
      new Date(Date.parse(completedAt) + MISSION_COOLDOWN_MS).toISOString(),
    );
  });

  it('POST /api/missions/accept rejects an unknown mission', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/missions/accept',
      payload: { missionId: 'nope' },
    });
    expect(res.statusCode).toBe(404);
    expect((res.json() as { error: string }).error).toBe('not_found');
  });
});
