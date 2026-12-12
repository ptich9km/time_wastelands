// v0.54: mission rooms are fought as waves on one battlefield. Clearing a wave
// extends the map to the right and spawns the next room; victory waits for the
// final wave.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { getMissionRunById } from '../server/game/entities/mission';
import { getMissionTokens } from '../server/game/entities/mission-currency';
import { buyMissionStoreOffer } from '../server/game/entities/mission-store';
import { updateCharacter } from '../server/db/character-repo';
import { getBattle } from '../server/db/battle-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { startBattle } from '../server/game/battle/service';
import { processBattleAction } from '../server/game/battle/service';
import { MISSION_WAVE_WIDTH } from '../server/game/battle/waves';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Волновик',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

function startMission(missionId: string, room = 0) {
  const mission = gameData.missions!.missions.find((entry) => entry.id === missionId)!;
  const character = getCharacter(db)!;
  db.prepare(
    `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
     VALUES (?, ?, ?, 'active')`,
  ).run(character.id, mission.id, room);
  const run = db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };
  const started = startBattle({
    db,
    gameData,
    character,
    mobIds: mission.rooms[room]!.mobIds,
    lang: 'ru',
    mission: {
      id: mission.id,
      runId: run.id,
      room,
      locationId: mission.battleLocationId,
    },
    maxMobs: 5,
  });
  if (!started.ok) throw new Error(started.error);
  return { mission, runId: run.id, state: started.state };
}

function killMobs(state: BattleState): BattleState {
  return {
    ...state,
    participants: state.participants.map((participant) =>
      participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
    ),
  };
}

describe('v0.54 mission waves', () => {
  it('wins an assassinate mission as soon as the target dies', () => {
    const { state, runId } = startMission('pepel_convoy');
    const target = state.participants.find(
      (participant) => participant.refId === 'bandit_leader',
    )!;
    const nextState = {
      ...state,
      participants: state.participants.map((participant) =>
        participant.id === target.id ? { ...participant, hp: 0 } : participant,
      ),
    };
    const result = processBattleAction({
      db,
      gameData,
      state: nextState,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('victory');
    expect(getMissionRunById(db, runId)?.status).toBe('completed');
    expect(getMissionTokens(db)).toBe(20);

    const bought = buyMissionStoreOffer(db, gameData, 'medkit_bundle');
    expect(bought.ok).toBe(true);
    expect(getMissionTokens(db)).toBe(15);

    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const away = buyMissionStoreOffer(db, gameData, 'medkit_bundle');
    expect(away).toEqual({ ok: false, error: 'not_at_office' });
  });

  it('wins a survive mission when the required round is reached', () => {
    const { state, runId } = startMission('clear_warehouse');
    expect(state.context.missionObjective).toBe('survive');
    expect(state.context.missionObjectiveRounds).toBe(4);
    const result = processBattleAction({
      db,
      gameData,
      state: { ...state, round: 3 },
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('victory');
    expect(getMissionRunById(db, runId)?.status).toBe('completed');
  });

  it('extends the map and spawns the next room after a wave dies', () => {
    const mission = gameData.missions!.missions.find(
      (entry) => entry.rooms.length === 3 && !entry.objective,
    )!;
    const character = getCharacter(db)!;
    db.prepare(
      `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
       VALUES (?, ?, 0, 'active')`,
    ).run(character.id, mission.id);
    const run = db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };

    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: mission.rooms[0]!.mobIds,
      lang: 'ru',
      mission: {
        id: mission.id,
        runId: run.id,
        room: 0,
        locationId: mission.battleLocationId,
      },
      maxMobs: 5,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    let state = started.state;
    expect(state.context.missionWave).toBe(0);
    expect(state.context.missionWaveTotal).toBe(3);

    const width0 = state.map.width;
    state = killMobs(state);
    const first = processBattleAction({
      db,
      gameData,
      state,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    state = first.state;
    expect(state.status).toBe('active');
    expect(state.context.missionWave).toBe(1);
    expect(state.map.width).toBe(width0 + MISSION_WAVE_WIDTH);
    expect(getMissionRunById(db, run.id)?.currentRoom).toBe(1);
    expect(
      state.participants.filter(
        (participant) => participant.kind === 'mob' && participant.hp > 0,
      ),
    ).toHaveLength(mission.rooms[1]!.mobIds.length);

    const width1 = state.map.width;
    state = killMobs(state);
    const second = processBattleAction({
      db,
      gameData,
      state,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    state = second.state;
    expect(state.context.missionWave).toBe(2);
    expect(state.map.width).toBe(width1 + MISSION_WAVE_WIDTH);
    expect(getMissionRunById(db, run.id)?.currentRoom).toBe(2);

    const finalState = killMobs(state);
    const final = processBattleAction({
      db,
      gameData,
      state: finalState,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(final.ok).toBe(true);
    if (!final.ok) return;
    expect(final.state.status).toBe('victory');
    expect(getBattle(db, final.state.id)?.map.width).toBe(width0 + MISSION_WAVE_WIDTH * 2);
    expect(getMissionRunById(db, run.id)?.status).toBe('completed');
  });
});
