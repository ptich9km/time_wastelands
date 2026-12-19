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
  it('does not finish an assassinate mission while other enemies are alive', () => {
    const { state, runId } = startMission('pepel_convoy');
    const target = state.participants.find(
      (participant) => participant.refId === 'bandit_leader',
    )!;
    const targetOnlyDead = {
      ...state,
      participants: state.participants.map((participant) =>
        participant.id === target.id ? { ...participant, hp: 0 } : participant,
      ),
    };
    const first = processBattleAction({
      db,
      gameData,
      state: targetOnlyDead,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.99,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.status).toBe('active');
    expect(getMissionRunById(db, runId)?.status).toBe('active');
    expect(getMissionTokens(db)).toBe(0);

    // Now clear every room; the mission pays only after the final wave.
    let current = first.state;
    for (let wave = 0; wave < 3; wave += 1) {
      current = killMobs(current);
      const result = processBattleAction({
        db,
        gameData,
        state: current,
        action: { type: 'endTurn' },
        lang: 'ru',
        rng: () => 0.99,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      current = result.state;
      if (wave < 2) expect(current.status).toBe('active');
    }
    expect(current.status).toBe('victory');
    expect(getMissionRunById(db, runId)?.status).toBe('completed');
    expect(getMissionTokens(db)).toBe(20);

    const bought = buyMissionStoreOffer(db, gameData, 'medkit_bundle');
    expect(bought.ok).toBe(true);
    expect(getMissionTokens(db)).toBe(15);

    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    const away = buyMissionStoreOffer(db, gameData, 'medkit_bundle');
    expect(away).toEqual({ ok: false, error: 'not_at_office' });
  });

  it('never wins a survive mission by passing enemy turns', () => {
    const { state } = startMission('caravan_escort');
    expect(state.context.missionObjective).toBe('survive');
    expect(state.context.missionObjectiveRounds).toBe(3);
    // v0.85: holding out for the old round count with living enemies no
    // longer completes the operation.
    const passed = processBattleAction({
      db,
      gameData,
      state: { ...state, round: 12 },
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.state.status).toBe('active');
  });

  it('completes a survive mission only after every wave is killed', () => {
    const { state, runId } = startMission('caravan_escort');
    let current = state;
    for (let wave = 0; wave < 3; wave += 1) {
      current = killMobs(current);
      const result = processBattleAction({
        db,
        gameData,
        state: current,
        action: { type: 'endTurn' },
        lang: 'ru',
        rng: () => 0.9,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      current = result.state;
      if (wave < 2) expect(current.status).toBe('active');
    }
    expect(current.status).toBe('victory');
    expect(current.context.missionWave).toBe(2);
    expect(getMissionRunById(db, runId)?.status).toBe('completed');
    // The final enemy turn must not bump the round or append a new round_start
    // line after the victory entry.
    expect(current.log[current.log.length - 1]?.text).not.toContain('Раунд');
  });

  it('rat-clearing missions require killing the enemies, not passing turns', () => {
    for (const id of ['clear_warehouse', 'start_medic_shift', 'rusty_factory_shift']) {
      const mission = gameData.missions!.missions.find((entry) => entry.id === id)!;
      expect(mission.objective?.type ?? 'eliminate', id).toBe('eliminate');
    }
    const { state } = startMission('clear_warehouse');
    const passed = processBattleAction({
      db,
      gameData,
      state: { ...state, round: 10 },
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.state.status).toBe('active');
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
